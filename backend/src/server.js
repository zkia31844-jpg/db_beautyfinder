import express from 'express'
import cors from 'cors'
import dotenv from 'dotenv'
import { createHash, randomBytes, scrypt as scryptCallback, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'
import { pool } from './db.js'

dotenv.config()

const scrypt = promisify(scryptCallback)
const app = express()
const port = Number(process.env.PORT || 4000)
const sessionDurationDays = 30

const configuredOrigins = (process.env.CORS_ORIGIN || '')
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean)
const allowedOrigins = new Set([
  'http://localhost:5173',
  'http://127.0.0.1:5173',
  ...configuredOrigins,
])

app.use(cors({
  origin: (origin, callback) => {
    if (!origin || allowedOrigins.has(origin)) return callback(null, true)
    return callback(new Error('Origin tidak diizinkan'))
  }
}))
app.use(express.json())

const asNumber = (value, fallback) => {
  const number = Number(value)
  return Number.isFinite(number) ? number : fallback
}

function hashToken(token) {
  return createHash('sha256').update(token).digest('hex')
}

async function hashPassword(password) {
  const salt = randomBytes(16).toString('hex')
  const derivedKey = await scrypt(password, salt, 64)
  return `scrypt$${salt}$${Buffer.from(derivedKey).toString('hex')}`
}

async function verifyPassword(password, storedHash) {
  const [algorithm, salt, expectedHash] = String(storedHash).split('$')
  if (algorithm !== 'scrypt' || !salt || !expectedHash) return false

  const derivedKey = Buffer.from(await scrypt(password, salt, 64))
  const expectedKey = Buffer.from(expectedHash, 'hex')
  return expectedKey.length === derivedKey.length && timingSafeEqual(expectedKey, derivedKey)
}

function readStoreIds(value, maximum) {
  if (value === undefined) return []
  if (!Array.isArray(value) || value.length > maximum) return null

  const ids = value.map(Number)
  if (ids.some((id) => !Number.isSafeInteger(id) || id < 1)) return null
  return [...new Set(ids)]
}

function getBearerToken(request) {
  const authorization = request.get('authorization') || ''
  const match = authorization.match(/^Bearer ([A-Za-z0-9_-]+)$/)
  return match?.[1] || null
}

function requireAuth(request, response, next) {
  const token = getBearerToken(request)
  if (!token) return response.status(401).json({ message: 'Silakan masuk untuk menyinkronkan data.' })

  pool.query(
    `SELECT u.user_id AS id, u.name, u.email
     FROM user_sessions s JOIN users u ON u.user_id=s.user_id
     WHERE s.token_hash=? AND s.expires_at > CURRENT_TIMESTAMP`,
    [hashToken(token)]
  ).then(([rows]) => {
    if (!rows.length) {
      return response.status(401).json({ message: 'Sesi berakhir. Silakan masuk kembali.' })
    }
    request.user = rows[0]
    request.tokenHash = hashToken(token)
    next()
  }).catch(next)
}

async function createSession(connection, userId) {
  const token = randomBytes(32).toString('base64url')
  await connection.query(
    `INSERT INTO user_sessions (user_id, token_hash, expires_at)
     VALUES (?, ?, DATE_ADD(CURRENT_TIMESTAMP, INTERVAL ? DAY))`,
    [userId, hashToken(token), sessionDurationDays]
  )
  return token
}

async function addHistoryEntry(connection, userId, storeId) {
  await connection.query(
    `INSERT INTO user_search_history (user_id, store_id)
     SELECT ?, store_id FROM cosmetic_stores WHERE store_id=?
     ON DUPLICATE KEY UPDATE viewed_at=CURRENT_TIMESTAMP(6)`,
    [userId, storeId]
  )
}

app.get('/api/health', async (_request, response) => {
  try {
    await pool.query('SELECT 1')
    response.json({ status: 'ok', database: 'connected' })
  } catch (error) {
    response.status(503).json({ status: 'error', database: 'disconnected' })
  }
})

app.post('/api/auth/register', async (request, response, next) => {
  const name = String(request.body?.name || '').trim()
  const email = String(request.body?.email || '').trim().toLowerCase()
  const password = String(request.body?.password || '')
  const favoriteIds = readStoreIds(request.body?.favorites, 100)
  const historyIds = readStoreIds(request.body?.history, 10)

  if (name.length < 1 || name.length > 100) {
    return response.status(400).json({ message: 'Nama wajib diisi (maksimal 100 karakter).' })
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 100) {
    return response.status(400).json({ message: 'Alamat email tidak valid.' })
  }
  if (password.length < 8 || password.length > 128) {
    return response.status(400).json({ message: 'Kata sandi harus terdiri dari 8 sampai 128 karakter.' })
  }
  if (!favoriteIds || !historyIds) {
    return response.status(400).json({ message: 'Data favorit atau riwayat tidak valid.' })
  }

  const connection = await pool.getConnection()
  try {
    await connection.beginTransaction()
    const passwordHash = await hashPassword(password)
    const [result] = await connection.query(
      'INSERT INTO users (name, email, password) VALUES (?, ?, ?)',
      [name, email, passwordHash]
    )
    const userId = result.insertId
    for (const storeId of favoriteIds) {
      await connection.query(
        `INSERT IGNORE INTO user_favorites (user_id, store_id)
         SELECT ?, store_id FROM cosmetic_stores WHERE store_id=?`,
        [userId, storeId]
      )
    }
    for (const storeId of [...historyIds].reverse()) {
      await addHistoryEntry(connection, userId, storeId)
    }
    const token = await createSession(connection, userId)
    await connection.commit()
    response.status(201).json({ token, user: { id: userId, name, email } })
  } catch (error) {
    await connection.rollback()
    if (error.code === 'ER_DUP_ENTRY') {
      return response.status(409).json({ message: 'Email tersebut sudah terdaftar.' })
    }
    next(error)
  } finally {
    connection.release()
  }
})

app.post('/api/auth/login', async (request, response, next) => {
  try {
    const email = String(request.body?.email || '').trim().toLowerCase()
    const password = String(request.body?.password || '')
    const [rows] = await pool.query(
      'SELECT user_id AS id, name, email, password FROM users WHERE email=?',
      [email]
    )
    if (!rows.length || !(await verifyPassword(password, rows[0].password))) {
      return response.status(401).json({ message: 'Email atau kata sandi salah.' })
    }

    const user = { id: rows[0].id, name: rows[0].name, email: rows[0].email }
    const token = await createSession(pool, user.id)
    response.json({ token, user })
  } catch (error) {
    next(error)
  }
})

app.get('/api/auth/me', requireAuth, (request, response) => {
  response.json({ user: request.user })
})

app.post('/api/auth/logout', requireAuth, async (request, response, next) => {
  try {
    await pool.query('DELETE FROM user_sessions WHERE token_hash=?', [request.tokenHash])
    response.json({ message: 'Anda berhasil keluar.' })
  } catch (error) {
    next(error)
  }
})

app.get('/api/account/data', requireAuth, async (request, response, next) => {
  try {
    const [favorites] = await pool.query(
      'SELECT store_id AS id FROM user_favorites WHERE user_id=? ORDER BY created_at DESC',
      [request.user.id]
    )
    const [history] = await pool.query(
      `SELECT s.store_id AS id, s.store_name AS name, s.address, s.phone,
              s.latitude, s.longitude, s.opening_hours AS openingHours,
              s.description, s.status, s.image_url AS imageUrl, 0 AS distanceKm,
              COALESCE((SELECT ROUND(AVG(r.rating), 1) FROM reviews r WHERE r.store_id=s.store_id), 0) AS rating,
              COALESCE((SELECT COUNT(*) FROM reviews r WHERE r.store_id=s.store_id), 0) AS reviewCount
       FROM user_search_history h
       JOIN cosmetic_stores s ON s.store_id=h.store_id
       WHERE h.user_id=?
       ORDER BY h.viewed_at DESC
       LIMIT 10`,
      [request.user.id]
    )
    response.json({
      favorites: favorites.map((favorite) => Number(favorite.id)),
      history,
    })
  } catch (error) {
    next(error)
  }
})

app.put('/api/account/favorites/:storeId', requireAuth, async (request, response, next) => {
  try {
    const storeId = Number(request.params.storeId)
    if (!Number.isSafeInteger(storeId) || storeId < 1) {
      return response.status(400).json({ message: 'ID toko tidak valid.' })
    }
    const [result] = await pool.query(
      `INSERT IGNORE INTO user_favorites (user_id, store_id)
       SELECT ?, store_id FROM cosmetic_stores WHERE store_id=?`,
      [request.user.id, storeId]
    )
    if (!result.affectedRows) {
      return response.status(404).json({ message: 'Toko tidak ditemukan.' })
    }
    response.json({ message: 'Favorit berhasil disimpan.' })
  } catch (error) {
    next(error)
  }
})

app.delete('/api/account/favorites/:storeId', requireAuth, async (request, response, next) => {
  try {
    const storeId = Number(request.params.storeId)
    if (!Number.isSafeInteger(storeId) || storeId < 1) {
      return response.status(400).json({ message: 'ID toko tidak valid.' })
    }
    await pool.query(
      'DELETE FROM user_favorites WHERE user_id=? AND store_id=?',
      [request.user.id, storeId]
    )
    response.json({ message: 'Favorit berhasil dihapus.' })
  } catch (error) {
    next(error)
  }
})

app.post('/api/account/history', requireAuth, async (request, response, next) => {
  try {
    const storeId = Number(request.body?.storeId)
    if (!Number.isSafeInteger(storeId) || storeId < 1) {
      return response.status(400).json({ message: 'ID toko tidak valid.' })
    }
    const connection = await pool.getConnection()
    try {
      await addHistoryEntry(connection, request.user.id, storeId)
      const [rows] = await connection.query(
        `SELECT store_id FROM user_search_history
         WHERE user_id=? ORDER BY viewed_at DESC LIMIT 10`,
        [request.user.id]
      )
      const retainedIds = rows.map((row) => Number(row.store_id))
      if (!retainedIds.length) {
        return response.status(404).json({ message: 'Toko tidak ditemukan.' })
      }
      await connection.query(
        'DELETE FROM user_search_history WHERE user_id=? AND store_id NOT IN (?)',
        [request.user.id, retainedIds]
      )
      const [store] = await connection.query(
        'SELECT store_id FROM cosmetic_stores WHERE store_id=?',
        [storeId]
      )
      if (!store.length) return response.status(404).json({ message: 'Toko tidak ditemukan.' })
      response.json({ message: 'Riwayat berhasil disimpan.' })
    } finally {
      connection.release()
    }
  } catch (error) {
    next(error)
  }
})

app.delete('/api/account/history', requireAuth, async (request, response, next) => {
  try {
    await pool.query('DELETE FROM user_search_history WHERE user_id=?', [request.user.id])
    response.json({ message: 'Riwayat berhasil dihapus.' })
  } catch (error) {
    next(error)
  }
})

app.get('/api/categories', async (_request, response, next) => {
  try {
    const [rows] = await pool.query(
      'SELECT category_id AS id, category_name AS name FROM categories ORDER BY category_name'
    )
    response.json(rows)
  } catch (error) {
    next(error)
  }
})

app.get('/api/stores', async (request, response, next) => {
  try {
    const latitude = asNumber(request.query.latitude, -2.1326)
    const longitude = asNumber(request.query.longitude, 106.1163)
    const radiusKm = Math.min(Math.max(asNumber(request.query.radius, 15), 1), 100)
    const category = String(request.query.category || '').trim()
    const search = String(request.query.search || '').trim()
    const includeAll = request.query.all === 'true'

    if (latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180) {
      return response.status(400).json({ message: 'Koordinat pengguna tidak valid.' })
    }

    const where = []
    const parameters = [longitude, latitude]

    if (category) {
      where.push('EXISTS (SELECT 1 FROM store_categories sc JOIN categories c ON c.category_id=sc.category_id WHERE sc.store_id=s.store_id AND c.category_name=?)')
      parameters.push(category)
    }
    if (search) {
      where.push('s.store_name LIKE ?')
      parameters.push(`%${search}%`)
    }

    const whereSql = where.length ? `AND ${where.join(' AND ')}` : ''
    const [rows] = await pool.query(
      `SELECT s.store_id AS id, s.store_name AS name, s.address, s.phone,
              s.latitude, s.longitude, s.opening_hours AS openingHours,
              s.description, s.status, s.image_url AS imageUrl,
              (ST_Distance_Sphere(s.location, ST_SRID(POINT(?, ?), 4326)) / 1000) AS distanceKm,
              COALESCE((SELECT ROUND(AVG(r.rating), 1) FROM reviews r WHERE r.store_id=s.store_id), 0) AS rating,
              COALESCE((SELECT COUNT(*) FROM reviews r WHERE r.store_id=s.store_id), 0) AS reviewCount,
              COALESCE((SELECT JSON_ARRAYAGG(c.category_name)
                FROM store_categories sc JOIN categories c ON c.category_id=sc.category_id
                WHERE sc.store_id=s.store_id), JSON_ARRAY()) AS categories
       FROM cosmetic_stores s
       WHERE s.status = 'active'
       ${whereSql}
       ${includeAll ? '' : 'HAVING distanceKm <= ?'}
       ORDER BY distanceKm ASC
       LIMIT 100`,
      includeAll ? parameters : [...parameters, radiusKm]
    )
    response.json(rows)
  } catch (error) {
    next(error)
  }
})

app.get('/api/stores/:id', async (request, response, next) => {
  try {
    const storeId = Number(request.params.id)
    if (!Number.isInteger(storeId) || storeId < 1) {
      return response.status(400).json({ message: 'ID toko tidak valid.' })
    }
    const [rows] = await pool.query(
      `SELECT s.store_id AS id, s.store_name AS name, s.address, s.phone,
              s.latitude, s.longitude, s.opening_hours AS openingHours,
              s.description, s.status, s.image_url AS imageUrl,
              COALESCE((SELECT ROUND(AVG(r.rating), 1) FROM reviews r WHERE r.store_id=s.store_id), 0) AS rating,
              COALESCE((SELECT COUNT(*) FROM reviews r WHERE r.store_id=s.store_id), 0) AS reviewCount,
              COALESCE((SELECT JSON_ARRAYAGG(c.category_name)
                FROM store_categories sc JOIN categories c ON c.category_id=sc.category_id
                WHERE sc.store_id=s.store_id), JSON_ARRAY()) AS categories
       FROM cosmetic_stores s WHERE s.store_id=?`,
      [storeId]
    )
    if (!rows.length) return response.status(404).json({ message: 'Toko tidak ditemukan.' })
    response.json(rows[0])
  } catch (error) {
    next(error)
  }
})

app.post('/api/stores/:id/reviews', async (request, response, next) => {
  try {
    const storeId = Number(request.params.id)
    const rating = Number(request.body?.rating)
    const comment = String(request.body?.comment || '').trim()
    if (!Number.isInteger(storeId) || storeId < 1) {
      return response.status(400).json({ message: 'ID toko tidak valid.' })
    }
    if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
      return response.status(400).json({ message: 'Rating harus bernilai 1 sampai 5.' })
    }
    if (comment.length > 500) {
      return response.status(400).json({ message: 'Komentar maksimal 500 karakter.' })
    }
    const [store] = await pool.query('SELECT store_id FROM cosmetic_stores WHERE store_id=?', [storeId])
    if (!store.length) return response.status(404).json({ message: 'Toko tidak ditemukan.' })

    await pool.query(
      'INSERT INTO reviews (store_id, rating, comment) VALUES (?, ?, ?)',
      [storeId, rating, comment]
    )
    response.status(201).json({ message: 'Ulasan berhasil disimpan.' })
  } catch (error) {
    next(error)
  }
})

app.use((error, _request, response, _next) => {
  if (error instanceof SyntaxError && error.status === 400 && 'body' in error) {
    return response.status(400).json({ message: 'Format JSON tidak valid.' })
  }
  console.error(error)
  response.status(500).json({ message: 'Terjadi kesalahan pada server.' })
})

app.listen(port, () => {
  console.log(`BeautyFinder API running at http://localhost:${port}`)
})
