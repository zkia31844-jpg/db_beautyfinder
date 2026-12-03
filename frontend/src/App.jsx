import { useEffect, useMemo, useState } from 'react'
import { MapContainer, Marker, Polyline, Popup, TileLayer, useMap } from 'react-leaflet'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import {
  Clock3,
  Heart,
  LocateFixed,
  LogOut,
  MapPin,
  Navigation,
  Search,
  SlidersHorizontal,
  Sparkles,
  Star,
  Store,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react'

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:4000/api'
const DEFAULT_LOCATION = { latitude: -2.1326, longitude: 106.1163 }

function readStoredArray(key) {
  const value = window.localStorage.getItem(key)
  if (!value) return []
  const parsed = JSON.parse(value)
  return Array.isArray(parsed) ? parsed : []
}

async function apiRequest(path, { token, method = 'GET', body } = {}) {
  const response = await fetch(`${API_URL}${path}`, {
    method,
    headers: {
      ...(body ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  })
  const data = await response.json().catch(() => ({}))
  if (!response.ok) {
    const error = new Error(data.message || 'Permintaan gagal. Silakan coba kembali.')
    error.status = response.status
    throw error
  }
  return data
}

function distanceInMeters(fromLatitude, fromLongitude, toLatitude, toLongitude) {
  const radians = (degrees) => (degrees * Math.PI) / 180
  const latitudeDelta = radians(toLatitude - fromLatitude)
  const longitudeDelta = radians(toLongitude - fromLongitude)
  const earthRadiusMeters = 6371000
  const haversine =
    Math.sin(latitudeDelta / 2) ** 2 +
    Math.cos(radians(fromLatitude)) *
      Math.cos(radians(toLatitude)) *
      Math.sin(longitudeDelta / 2) ** 2
  return earthRadiusMeters * 2 * Math.atan2(Math.sqrt(haversine), Math.sqrt(1 - haversine))
}

function describeManeuver(step, storeName) {
  const maneuver = step.maneuver || {}
  const road = step.name ? ` menuju ${step.name}` : ''
  if (maneuver.type === 'arrive') return `Anda akan segera tiba di ${storeName}.`
  if (maneuver.type === 'roundabout' || maneuver.type === 'rotary') {
    return `Dalam kurang dari 100 meter, masuk bundaran${road}.`
  }

  const turns = {
    left: 'belok kiri',
    right: 'belok kanan',
    'slight left': 'belok sedikit ke kiri',
    'slight right': 'belok sedikit ke kanan',
    'sharp left': 'belok tajam ke kiri',
    'sharp right': 'belok tajam ke kanan',
    uturn: 'putar balik',
    straight: 'lanjutkan lurus',
  }
  const direction = turns[maneuver.modifier]
  if (direction) return `Dalam kurang dari 100 meter, ${direction}${road}.`
  return `Dalam kurang dari 100 meter, lanjutkan${road || ' lurus'}.`
}

const storeIcon = L.divIcon({
  className: 'beauty-marker',
  html: '<span>✦</span>',
  iconSize: [38, 38],
  iconAnchor: [19, 38],
  popupAnchor: [0, -34],
})

const userIcon = L.divIcon({
  className: 'user-marker',
  html: '<span></span>',
  iconSize: [22, 22],
  iconAnchor: [11, 11],
})

function MapUpdater({ position }) {
  const map = useMap()
  useEffect(() => {
    map.flyTo([position.latitude, position.longitude], 13, { duration: 0.8 })
  }, [map, position])
  return null
}

function RouteMapUpdater({ coordinates }) {
  const map = useMap()
  useEffect(() => {
    if (coordinates.length > 1) {
      map.fitBounds(coordinates, { padding: [48, 48], maxZoom: 16 })
    }
  }, [coordinates, map])
  return null
}

function App() {
  const [location, setLocation] = useState(DEFAULT_LOCATION)
  const [hasPreciseLocation, setHasPreciseLocation] = useState(false)
  const [stores, setStores] = useState([])
  const [categories, setCategories] = useState([])
  const [selectedCategory, setSelectedCategory] = useState('')
  const [search, setSearch] = useState('')
  const [radius, setRadius] = useState(15)
  const [selectedStoreId, setSelectedStoreId] = useState(null)
  const [route, setRoute] = useState(null)
  const [routeLoading, setRouteLoading] = useState(false)
  const [routeError, setRouteError] = useState('')
  const [routePanelOpen, setRoutePanelOpen] = useState(true)
  const [voiceGuidance, setVoiceGuidance] = useState(false)
  const [voiceMessage, setVoiceMessage] = useState('')
  const [listMode, setListMode] = useState('nearby')
  const [favoriteIds, setFavoriteIds] = useState(() => readStoredArray('beautyfinder:favorites'))
  const [searchHistory, setSearchHistory] = useState(() => readStoredArray('beautyfinder:history'))
  const [authToken, setAuthToken] = useState(() => window.localStorage.getItem('beautyfinder:token') || '')
  const [currentUser, setCurrentUser] = useState(null)
  const [authDialogOpen, setAuthDialogOpen] = useState(false)
  const [authMode, setAuthMode] = useState('login')
  const [authName, setAuthName] = useState('')
  const [authEmail, setAuthEmail] = useState('')
  const [authPassword, setAuthPassword] = useState('')
  const [authBusy, setAuthBusy] = useState(false)
  const [authError, setAuthError] = useState('')
  const [accountFeedback, setAccountFeedback] = useState('')
  const [loading, setLoading] = useState(true)
  const [locating, setLocating] = useState(false)
  const [error, setError] = useState('')
  const [locationMessage, setLocationMessage] = useState('')

  useEffect(() => {
    fetch(`${API_URL}/categories`)
      .then((response) => response.json())
      .then(setCategories)
      .catch(() => setCategories([]))
  }, [])

  useEffect(() => {
    window.localStorage.setItem('beautyfinder:favorites', JSON.stringify(favoriteIds))
  }, [favoriteIds])

  useEffect(() => {
    window.localStorage.setItem('beautyfinder:history', JSON.stringify(searchHistory))
  }, [searchHistory])

  useEffect(() => {
    if (!authToken) return undefined

    let active = true
    async function restoreAccount() {
      try {
        const { user } = await apiRequest('/auth/me', { token: authToken })
        const data = await apiRequest('/account/data', { token: authToken })
        if (!active) return
        setCurrentUser(user)
        setFavoriteIds(data.favorites)
        setSearchHistory(data.history)
      } catch (requestError) {
        if (!active) return
        if (requestError.status === 401) {
          window.localStorage.removeItem('beautyfinder:token')
          window.localStorage.removeItem('beautyfinder:favorites')
          window.localStorage.removeItem('beautyfinder:history')
          setAuthToken('')
          setCurrentUser(null)
          setFavoriteIds([])
          setSearchHistory([])
        } else {
          setAccountFeedback(`Sinkronisasi akun gagal: ${requestError.message}`)
        }
      }
    }

    restoreAccount()
    return () => {
      active = false
    }
  }, [authToken])

  useEffect(() => {
    const controller = new AbortController()
    const parameters = new URLSearchParams({
      latitude: location.latitude,
      longitude: location.longitude,
      radius,
      ...(listMode === 'favorites' ? { all: 'true' } : {}),
      ...(selectedCategory ? { category: selectedCategory } : {}),
      ...(search ? { search } : {}),
    })
    fetch(`${API_URL}/stores?${parameters}`, { signal: controller.signal })
      .then((response) => {
        if (!response.ok) throw new Error('Gagal memuat toko')
        return response.json()
      })
      .then((data) => setStores(data))
      .catch((requestError) => {
        if (requestError.name !== 'AbortError') setError('Data toko belum dapat dimuat.')
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false)
      })
    return () => controller.abort()
  }, [location, radius, selectedCategory, search, listMode])

  const nearestStore = useMemo(() => stores[0], [stores])
  const selectedStore = useMemo(
    () => stores.find((store) => store.id === selectedStoreId)
      || searchHistory.find((store) => store.id === selectedStoreId),
    [stores, searchHistory, selectedStoreId]
  )
  const visibleStores = useMemo(() => {
    if (listMode === 'favorites') {
      return stores.filter((store) => favoriteIds.includes(Number(store.id)))
    }
    if (listMode === 'history') {
      return searchHistory.map((store) => ({
        ...store,
        distanceKm: distanceInMeters(
          location.latitude,
          location.longitude,
          Number(store.latitude),
          Number(store.longitude)
        ) / 1000,
      }))
    }
    return stores
  }, [favoriteIds, listMode, location, searchHistory, stores])
  const destinationLatitude = selectedStore?.latitude
  const destinationLongitude = selectedStore?.longitude
  const destinationName = selectedStore?.name

  useEffect(() => {
    if (!selectedStoreId || destinationLatitude == null || destinationLongitude == null) return undefined

    const controller = new AbortController()
    const coordinates = `${location.longitude},${location.latitude};${destinationLongitude},${destinationLatitude}`
    fetch(
      `https://router.project-osrm.org/route/v1/driving/${coordinates}?overview=full&geometries=geojson&steps=true`,
      { signal: controller.signal }
    )
      .then((response) => {
        if (!response.ok) throw new Error('Layanan rute tidak tersedia.')
        return response.json()
      })
      .then((data) => {
        const routeCoordinates = data.routes?.[0]?.geometry?.coordinates
        if (!routeCoordinates?.length) throw new Error('Jalur jalan tidak ditemukan.')
        setRoute({
          storeId: selectedStoreId,
          coordinates: routeCoordinates.map(([longitude, latitude]) => [latitude, longitude]),
          distanceKm: data.routes[0].distance / 1000,
          durationMinutes: Math.ceil(data.routes[0].duration / 60),
          steps: data.routes[0].legs.flatMap((leg) =>
            leg.steps
              .filter((step) => step.maneuver?.location && step.maneuver.type !== 'depart')
              .map((step) => ({
                location: step.maneuver.location,
                instruction: describeManeuver(step, destinationName || 'toko tujuan'),
              }))
          ),
        })
      })
      .catch((requestError) => {
        if (requestError.name !== 'AbortError') {
          setRouteError('Jalur belum dapat dimuat. Anda masih bisa membuka navigasi Google Maps.')
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setRouteLoading(false)
      })

    return () => controller.abort()
  }, [location.latitude, location.longitude, selectedStoreId, destinationLatitude, destinationLongitude, destinationName])

  function selectStore(store) {
    setSelectedStoreId(store.id)
    setSearchHistory((current) => [
      store,
      ...current.filter((item) => item.id !== store.id),
    ].slice(0, 10))
    if (authToken) {
      apiRequest('/account/history', {
        token: authToken,
        method: 'POST',
        body: { storeId: Number(store.id) },
      }).then(() => {
        setAccountFeedback('')
      }).catch((requestError) => {
        setAccountFeedback(`Riwayat belum tersinkron: ${requestError.message}`)
      })
    }
    setRoute(null)
    setRouteError('')
    setRouteLoading(true)
    setRoutePanelOpen(true)
    setVoiceGuidance(false)
    setVoiceMessage('')
  }

  async function toggleFavorite(store) {
    const storeId = Number(store.id)
    const isFavorite = favoriteIds.includes(storeId)
    if (authToken) {
      try {
        await apiRequest(`/account/favorites/${storeId}`, {
          token: authToken,
          method: isFavorite ? 'DELETE' : 'PUT',
        })
      } catch (requestError) {
        setAccountFeedback(`Favorit belum tersinkron: ${requestError.message}`)
        return
      }
    }
    setFavoriteIds((current) => isFavorite
      ? current.filter((id) => id !== storeId)
      : [storeId, ...current])
  }

  function selectListMode(mode) {
    if (mode === listMode) return
    setListMode(mode)
    setLoading(true)
    setError('')
  }

  async function clearSearchHistory() {
    if (!searchHistory.length) return
    if (!window.confirm('Hapus semua riwayat toko yang pernah dipilih?')) return
    if (authToken) {
      try {
        await apiRequest('/account/history', { token: authToken, method: 'DELETE' })
      } catch (requestError) {
        setAccountFeedback(`Riwayat belum dapat dihapus: ${requestError.message}`)
        return
      }
    }
    setSearchHistory([])
    setAccountFeedback('')
  }

  async function submitAuth(event) {
    event.preventDefault()
    setAuthError('')
    setAuthBusy(true)
    try {
      const body = {
        email: authEmail,
        password: authPassword,
        ...(authMode === 'register' ? {
          name: authName,
          favorites: favoriteIds.map(Number),
          history: searchHistory.map((store) => Number(store.id)),
        } : {}),
      }
      const data = await apiRequest(`/auth/${authMode === 'register' ? 'register' : 'login'}`, {
        method: 'POST',
        body,
      })
      if (authMode === 'login') {
        setFavoriteIds([])
        setSearchHistory([])
      }
      window.localStorage.setItem('beautyfinder:token', data.token)
      setAuthToken(data.token)
      setCurrentUser(data.user)
      setAuthDialogOpen(false)
      setAuthPassword('')
      setAccountFeedback('Favorit dan riwayat akun siap disinkronkan di perangkat ini.')
    } catch (requestError) {
      setAuthError(requestError.message)
    } finally {
      setAuthBusy(false)
    }
  }

  async function logout() {
    try {
      await apiRequest('/auth/logout', { token: authToken, method: 'POST' })
      window.localStorage.removeItem('beautyfinder:token')
      window.localStorage.removeItem('beautyfinder:favorites')
      window.localStorage.removeItem('beautyfinder:history')
      setAuthToken('')
      setCurrentUser(null)
      setFavoriteIds([])
      setSearchHistory([])
      setListMode('nearby')
      setAccountFeedback('Anda sudah keluar dari akun.')
    } catch (requestError) {
      setAccountFeedback(`Belum dapat keluar dari akun: ${requestError.message}`)
    }
  }

  function toggleVoiceGuidance() {
    if (voiceGuidance) {
      setVoiceGuidance(false)
      setVoiceMessage('Panduan suara dimatikan.')
      return
    }
    if (!route?.steps.length) {
      setVoiceMessage('Tunggu sampai jalur jalan selesai dimuat.')
      return
    }
    if (!hasPreciseLocation) {
      setVoiceMessage('Aktifkan Lokasi Saya terlebih dahulu untuk panduan suara.')
      return
    }
    if (!navigator.geolocation || !('speechSynthesis' in window)) {
      setVoiceMessage('Panduan suara memerlukan GPS dan dukungan suara browser.')
      return
    }
    setVoiceMessage('Izinkan akses lokasi untuk memulai panduan suara.')
    setVoiceGuidance(true)
  }

  function selectCategory(category) {
    if (category !== selectedCategory) {
      setLoading(true)
      setError('')
    }
    setSelectedCategory(category)
  }

  function updateLocation(nextLocation) {
    if (
      nextLocation.latitude !== location.latitude ||
      nextLocation.longitude !== location.longitude
    ) {
      setLoading(true)
      setError('')
      setRoute(null)
      setRouteError('')
      setRouteLoading(Boolean(selectedStoreId))
      setVoiceGuidance(false)
    }
    setLocation(nextLocation)
  }

  function locateUser() {
    if (!navigator.geolocation) {
      setLocationMessage('Browser tidak mendukung geolokasi — jarak dihitung dari pusat Pangkalpinang.')
      return
    }
    setLocating(true)
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        updateLocation({ latitude: coords.latitude, longitude: coords.longitude })
        setHasPreciseLocation(true)
        setLocationMessage('')
        setLocating(false)
      },
      () => {
        updateLocation(DEFAULT_LOCATION)
        setHasPreciseLocation(false)
        setLocationMessage('Lokasi belum aktif — jarak dihitung dari pusat Pangkalpinang.')
        setLocating(false)
      },
      { enableHighAccuracy: true, timeout: 10000 }
    )
  }

  function openDirections(store) {
    const origin = `${location.latitude},${location.longitude}`
    window.open(
      `https://www.google.com/maps/dir/?api=1&origin=${origin}&destination=${store.latitude},${store.longitude}&travelmode=driving&dir_action=navigate`,
      '_blank',
      'noopener,noreferrer'
    )
  }

  useEffect(() => {
    if (!voiceGuidance || !route?.steps.length || !selectedStore) return undefined

    let nextStepIndex = 0
    const watchId = navigator.geolocation.watchPosition(
      ({ coords }) => {
        const nextStep = route.steps[nextStepIndex]
        if (!nextStep) return
        const [stepLongitude, stepLatitude] = nextStep.location
        const distance = distanceInMeters(
          coords.latitude,
          coords.longitude,
          stepLatitude,
          stepLongitude
        )
        if (distance > 100) return

        const utterance = new SpeechSynthesisUtterance(nextStep.instruction)
        utterance.lang = 'id-ID'
        window.speechSynthesis.speak(utterance)
        setVoiceMessage(nextStep.instruction)
        nextStepIndex += 1
      },
      () => {
        setVoiceMessage('Lokasi GPS tidak tersedia. Panduan suara dihentikan.')
        setVoiceGuidance(false)
      },
      { enableHighAccuracy: true, maximumAge: 2000, timeout: 10000 }
    )

    return () => {
      navigator.geolocation.clearWatch(watchId)
      window.speechSynthesis.cancel()
    }
  }, [route, selectedStore, voiceGuidance])

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand">
          <div className="brand-mark"><Sparkles size={19} /></div>
          <span>BeautyFinder</span>
        </div>
        <nav>
          <a className="active" href="#jelajahi">Jelajahi</a>
          <a href="#hasil">Toko Terdekat</a>
        </nav>
        <div className="topbar-actions">
          {currentUser ? (
            <button className="account-button signed-in" type="button" onClick={logout} title={`Keluar dari akun ${currentUser.name}`}>
              <LogOut size={16} />
              <span>{currentUser.name}</span>
            </button>
          ) : (
            <button
              className="account-button"
              type="button"
              onClick={() => {
                setAuthMode('login')
                setAuthError('')
                setAuthDialogOpen(true)
              }}
            >
              Masuk / Daftar
            </button>
          )}
          <button className="location-button" type="button" onClick={locateUser}>
            <LocateFixed size={18} />
            {locating ? 'Mencari...' : 'Lokasi Saya'}
          </button>
        </div>
      </header>

      <main>
        <section className="hero" id="jelajahi">
          <div className="hero-copy">
            <div className="eyebrow"><span></span> Temukan glow-mu</div>
            <h1>Toko kecantikan<br /><em>terdekat,</em> paling pas.</h1>
            <p>Temukan skincare, makeup, dan perawatan favoritmu di Pangkalpinang.</p>
            <div className="search-box">
              <Search size={21} />
              <input
                value={search}
                onChange={(event) => {
                  setLoading(true)
                  setError('')
                  setSearch(event.target.value)
                }}
                placeholder="Cari nama toko kecantikan..."
              />
              <button type="button" onClick={locateUser}>
                <LocateFixed size={18} />
              </button>
            </div>
          </div>
          <div className="hero-art" aria-hidden="true">
            <div className="orbit orbit-one"></div>
            <div className="orbit orbit-two"></div>
            <div className="bottle bottle-pink"><span>GLOW</span></div>
            <div className="bottle bottle-cream"><span>SKIN</span></div>
            <div className="flower flower-one">✿</div>
            <div className="flower flower-two">✦</div>
          </div>
        </section>

        <section className="discovery">
          <div className="filter-row">
            <button className={`filter-pill ${selectedCategory === '' ? 'active' : ''}`} onClick={() => selectCategory('')}>
              Semua
            </button>
            {categories.map((category) => (
              <button
                key={category.id}
                className={`filter-pill ${selectedCategory === category.name ? 'active' : ''}`}
                onClick={() => selectCategory(category.name)}
              >
                {category.name}
              </button>
            ))}
            <label className="radius-control">
              <SlidersHorizontal size={16} />
              <select value={radius} onChange={(event) => {
                setLoading(true)
                setError('')
                setRadius(Number(event.target.value))
              }}>
                <option value={5}>Dalam 5 km</option>
                <option value={10}>Dalam 10 km</option>
                <option value={15}>Dalam 15 km</option>
                <option value={30}>Dalam 30 km</option>
              </select>
            </label>
          </div>
          {accountFeedback && <div className="account-feedback" role="status">{accountFeedback}</div>}

          <div className="content-grid" id="hasil">
            <div className="results">
              <div className="store-list-toolbar">
                <div className="store-list-tabs" role="tablist" aria-label="Daftar toko">
                  <button
                    type="button"
                    className={listMode === 'nearby' ? 'active' : ''}
                    onClick={() => selectListMode('nearby')}
                  >
                    <MapPin size={15} /> Terdekat
                  </button>
                  <button
                    type="button"
                    className={listMode === 'favorites' ? 'active' : ''}
                    onClick={() => selectListMode('favorites')}
                  >
                    <Heart size={15} /> Favorit {favoriteIds.length > 0 && `(${favoriteIds.length})`}
                  </button>
                  <button
                    type="button"
                    className={listMode === 'history' ? 'active' : ''}
                    onClick={() => selectListMode('history')}
                  >
                    <Clock3 size={15} /> Riwayat {searchHistory.length > 0 && `(${searchHistory.length})`}
                  </button>
                </div>
                {listMode === 'history' && (
                  <button
                    className="clear-history-button"
                    type="button"
                    onClick={clearSearchHistory}
                    disabled={searchHistory.length === 0}
                  >
                    <Trash2 size={14} /> Hapus riwayat
                  </button>
                )}
              </div>
              <div className="section-heading">
                <div>
                  <span>{listMode === 'nearby' ? 'REKOMENDASI TERDEKAT' : listMode === 'favorites' ? 'TOKO TERSIMPAN' : 'TOKO TERAKHIR DILIHAT'}</span>
                  <h2>{listMode === 'nearby' ? (nearestStore ? 'Pilihan paling dekat' : 'Toko kecantikan') : listMode === 'favorites' ? 'Favorit saya' : 'Riwayat toko'}</h2>
                </div>
                <strong>{visibleStores.length} tempat</strong>
              </div>

              {loading && <div className="empty-state">Memuat toko terdekat...</div>}
              {!loading && error && <div className="empty-state">{error}</div>}
              {!loading && !error && visibleStores.length === 0 && (
                <div className="empty-state">
                  {listMode === 'favorites' ? 'Belum ada toko favorit. Simpan toko dengan ikon hati.' : listMode === 'history' ? 'Toko yang dipilih akan muncul di sini.' : 'Belum ada toko dalam radius ini.'}
                </div>
              )}
              {!loading && visibleStores.map((store, index) => (
                <article
                  className={`store-card ${selectedStoreId === store.id ? 'selected' : ''}`}
                  key={store.id}
                >
                  <div className="store-number">{String(index + 1).padStart(2, '0')}</div>
                  <div className="store-info">
                    <div className="store-title-row">
                      <h3>{store.name}</h3>
                      <span className={`open-badge ${store.status !== 'active' ? 'closed' : ''}`}>
                        {store.status === 'active' ? 'TERDAFTAR' : 'TIDAK AKTIF'}
                      </span>
                    </div>
                    <p><MapPin size={15} /> {store.address}</p>
                    <div className="store-meta">
                      <span><Star size={15} fill="currentColor" /> {Number(store.rating).toFixed(1)} <small>({store.reviewCount})</small></span>
                      <span><Store size={15} /> {store.openingHours}</span>
                    </div>
                  </div>
                  <div className="store-action">
                    <strong>{Number(store.distanceKm).toFixed(1)}<small> km</small></strong>
                    <div className="store-action-buttons">
                      <button
                        type="button"
                        className={`favorite-button ${favoriteIds.includes(Number(store.id)) ? 'favorited' : ''}`}
                        onClick={() => toggleFavorite(store)}
                        aria-label={`${favoriteIds.includes(Number(store.id)) ? 'Hapus dari' : 'Simpan ke'} favorit ${store.name}`}
                        aria-pressed={favoriteIds.includes(Number(store.id))}
                      >
                        <Heart size={17} fill={favoriteIds.includes(Number(store.id)) ? 'currentColor' : 'none'} />
                      </button>
                      <button
                        type="button"
                        className={selectedStoreId === store.id ? 'selected' : ''}
                        onClick={() => selectStore(store)}
                        aria-label={`Tampilkan rute ke ${store.name}`}
                        aria-pressed={selectedStoreId === store.id}
                      >
                        <Navigation size={17} />
                      </button>
                    </div>
                  </div>
                </article>
              ))}
            </div>

            <div className="map-panel">
              <MapContainer
                center={[location.latitude, location.longitude]}
                zoom={13}
                scrollWheelZoom
                className="map"
              >
                <TileLayer
                  attribution="&copy; OpenStreetMap"
                  url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
                />
                <MapUpdater position={location} />
                {route?.storeId === selectedStoreId && (
                  <>
                    <Polyline
                      positions={route.coordinates}
                      pathOptions={{ color: '#dd7195', weight: 6, opacity: 0.88 }}
                    />
                    <RouteMapUpdater coordinates={route.coordinates} />
                  </>
                )}
                <Marker position={[location.latitude, location.longitude]} icon={userIcon}>
                  <Popup>Lokasi Anda</Popup>
                </Marker>
                {stores.map((store) => (
                  <Marker
                    key={store.id}
                    position={[store.latitude, store.longitude]}
                    icon={storeIcon}
                    eventHandlers={{ click: () => selectStore(store) }}
                  >
                    <Popup>
                      <strong>{store.name}</strong><br />
                      {Number(store.distanceKm).toFixed(1)} km dari lokasi Anda
                    </Popup>
                  </Marker>
                ))}
              </MapContainer>
              <div className="map-status">
                <MapPin size={14} />
                {hasPreciseLocation ? 'Lokasi Anda aktif' : 'Pusat Pangkalpinang'}
              </div>
              <button className="map-location" type="button" onClick={locateUser}>
                <LocateFixed size={18} />
              </button>
              {locationMessage && <div className="location-message">{locationMessage}</div>}
              {selectedStore && routePanelOpen && (
                <div className="route-card">
                  <div className="route-card-top">
                    <div className="route-card-heading">
                      <span>RUTE TERPILIH</span>
                      <strong>{selectedStore.name}</strong>
                    </div>
                    <button className="route-close" type="button" onClick={() => setRoutePanelOpen(false)} aria-label="Tutup panel rute">
                      <X size={18} />
                    </button>
                  </div>
                  <p className="route-disclosure">
                    Jalur berkendara dihitung OpenStreetMap dari lokasi Anda.
                  </p>
                  {routeLoading && <p className="route-feedback">Mencari jalur jalan...</p>}
                  {!routeLoading && route && route.storeId === selectedStore.id && (
                    <p className="route-feedback">
                      {route.distanceKm.toFixed(1)} km · sekitar {route.durationMinutes} menit berkendara
                    </p>
                  )}
                  {!routeLoading && routeError && <p className="route-feedback route-error">{routeError}</p>}
                  {voiceMessage && <p className="route-feedback voice-message">{voiceMessage}</p>}
                  <button
                    className="voice-button"
                    type="button"
                    onClick={toggleVoiceGuidance}
                    disabled={!route?.steps.length && !voiceGuidance}
                  >
                    {voiceGuidance ? <VolumeX size={15} /> : <Volume2 size={15} />}
                    {voiceGuidance ? 'Matikan panduan suara' : 'Mulai panduan suara'}
                  </button>
                  <button type="button" onClick={() => openDirections(selectedStore)}>
                    <Navigation size={15} /> Navigasi Google Maps
                  </button>
                </div>
              )}
              {selectedStore && !routePanelOpen && (
                <button className="route-reopen" type="button" onClick={() => setRoutePanelOpen(true)}>
                  <Navigation size={15} /> Buka panel rute
                </button>
              )}
            </div>
          </div>
        </section>
      </main>
      {authDialogOpen && (
        <div className="auth-overlay">
          <section className="auth-dialog" role="dialog" aria-modal="true" aria-labelledby="auth-title">
            <button className="auth-close" type="button" onClick={() => setAuthDialogOpen(false)} aria-label="Tutup">
              <X size={18} />
            </button>
            <span className="auth-eyebrow">BEAUTYFINDER ACCOUNT</span>
            <h2 id="auth-title">{authMode === 'register' ? 'Buat akun baru' : 'Masuk ke akun'}</h2>
            <p>Favorit dan riwayat akan tersimpan di akun, agar bisa diakses dari perangkat lain.</p>
            <form onSubmit={submitAuth}>
              {authMode === 'register' && (
                <label>
                  Nama
                  <input
                    autoComplete="name"
                    value={authName}
                    onChange={(event) => setAuthName(event.target.value)}
                    maxLength={100}
                    required
                  />
                </label>
              )}
              <label>
                Email
                <input
                  type="email"
                  autoComplete="email"
                  value={authEmail}
                  onChange={(event) => setAuthEmail(event.target.value)}
                  maxLength={100}
                  required
                />
              </label>
              <label>
                Kata sandi
                <input
                  type="password"
                  autoComplete={authMode === 'register' ? 'new-password' : 'current-password'}
                  value={authPassword}
                  onChange={(event) => setAuthPassword(event.target.value)}
                  minLength={8}
                  maxLength={128}
                  required
                />
              </label>
              {authMode === 'register' && (
                <small className="auth-note">Minimal 8 karakter. Data favorit dan riwayat di browser ini akan ditambahkan ke akun.</small>
              )}
              {authError && <div className="auth-error" role="alert">{authError}</div>}
              <button className="auth-submit" type="submit" disabled={authBusy}>
                {authBusy ? 'Memproses...' : authMode === 'register' ? 'Daftar dan sinkronkan' : 'Masuk'}
              </button>
            </form>
            <button
              className="auth-switch"
              type="button"
              onClick={() => {
                setAuthMode(authMode === 'register' ? 'login' : 'register')
                setAuthError('')
              }}
            >
              {authMode === 'register' ? 'Sudah punya akun? Masuk' : 'Belum punya akun? Daftar'}
            </button>
          </section>
        </div>
      )}
    </div>
  )
}

export default App
