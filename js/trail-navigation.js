
import { haversineDistance } from "./gps.js"
import { notify } from "./utils.js"

import {
  startIcon,
  endIcon,
  userIcon,
  accuracyCircleStyle,
  trailLineStyle,
  trailDoneStyle,
  trailRemainingStyle
} from "./markers.js"


const TRAILHEAD_THRESHOLD = 30
const MAX_DISTANCE = 10
const MAX_ACCURACY = 20
const OFF_ROUTE_THRESHOLD = 20
const COMPLETION_THRESHOLD = 10

const ONLINE_ROUTE_DEVIATION_THRESHOLD = 20
const ONLINE_DEVIATION_FIXES_REQUIRED = 3
const ONLINE_ROUTE_REROUTE_COOLDOWN = 15000
const CONNECTION_CHECK_INTERVAL = 15000

const geo_optional_args = {
  enableHighAccuracy: true,
  timeout: 120000,
  maximumAge: 0
}

const navigationProfile = Object.freeze({
  car: "driving-car",
  walking: "foot-walking",
  hiking: "foot-hiking",
  bicycle: "cycling-regular",
  mountainBike: "cycling-mountain",
  eBike: "cycling-electric",
  roadCycling: "cycling-road",
  wheelchair: "wheelchair"
})


const followDirectionModalScrim = document.querySelector('#followDirectionModalScrim')
const followDirectionModal = document.querySelector('#followDirectionModal')
const followDirectionTrailName = document.querySelector('#followDirectionTrailName')
const directionForward = document.querySelector('#directionForward')
const directionReverse = document.querySelector('#directionReverse')
const cancelFollowDirectionBtn = document.querySelector('#cancelFollowDirectionBtn')
const confirmFollowDirectionBtn = document.querySelector('#confirmFollowDirectionBtn')
const actionContainer = document.querySelector('#action-btn-container')
const directionContainer = document.querySelector('.direction-picker')

const trailProgressNotice = document.querySelector('#trailProgressNotice')
const closeTrailProgressBtn = document.querySelector('#closeTrailProgressBtn')

const progressCovered = document.querySelector('#progressCovered')
const progressRemaining = document.querySelector('#progressRemaining')
const progressEta = document.querySelector('#progressEta')
const progressFill = document.querySelector('#progressFill')

const travelModalScrim = document.querySelector('#travelModalScrim')
const travelModal = document.querySelector('#travel-modal')
const travelOptions = document.querySelector('#travelOptions')
const navigationModeContinueBtn = document.querySelector('#navigationModeContinueBtn')
const navigationModeCancelBtn = document.querySelector('#navigationModeCancelBtn')
const followControls = document.querySelector('#followControls')

// Support the generated button ID while preserving
// the original ID used by trail-details.js.
const followIdleBtn = document.querySelector(
  '#followIdleBtn, #followTrailBtn'
)

const followPauseBtn = document.querySelector('#followPauseBtn')
const followResumeBtn = document.querySelector('#followResumeBtn')
const followStopBtn = document.querySelector('#followStopBtn')

// Stop navigation confirmation modal
const stopNavigationModalScrim = document.querySelector(
  '#stopNavigationModalScrim'
)
const stopNavigationModal = document.querySelector(
  '#stopNavigationModal'
)
const cancelStopNavigationBtn = document.querySelector(
  '#cancelStopNavigationBtn'
)
const confirmStopNavigationBtn = document.querySelector(
  '#confirmStopNavigationBtn'
)


let geolocation
let watchID = null
let isWatching = false
let map
let polylineCoords
let currentLocationMarker
let clickedElementID
let trailCoords
let directionValue
let isApproaching = false
let isFollowing = false
let isCompleted = false
let navigationCoords
let isOffRoute = false
let currentTrailIndex = 0
let totalDistance
let navigationStartIndex = 0
let navigationDistance = 0
let isRecovering = false
let previousDistanceCovered = 0
let nextNotificationDistance = 0
let followStartTime = null
let progressNoticeTimeout = null
let hasNavigationStarted = false
let hasInternet = false
let navigationModeValue = "walking"
let hasSelectedNavigationMode = false

let startLocationMarker
let endLocationMarker
let accuracyCircle
let completedTrail
let remainingTrail

let latestCoords = null
let onlineTargetIndex = null
let onlineRouteLine = null
let onlineRouteCoords = []

let isOnlineRouting = false
let isTravelModalOpen = false
let isCheckingConnection = false
let isFetchingOnlineRoute = false

let hasWarnedNoInternet = false
let lastConnectionCheckAt = 0
let lastOnlineRouteRequestAt = 0
let onlineDeviationCount = 0

let isNavigationActive = false
let isPaused = false

// Invalidates asynchronous route requests when a session ends.
let navigationSessionId = 0


function success_callback(position) {
  const { latitude, longitude, accuracy } = position.coords

  let coords = {
    lat: latitude,
    long: longitude,
    accuracy,
    timestamp: position.timestamp
  }

  handleCoords(coords)
}


function error_callback(error) {
  let user_error_str = ""

  switch (error.code) {
    case 1:
      console.warn("User denied location access")
      user_error_str = "You denied location access. Kindly allow location for this site."
      notify(user_error_str, "toast-error")
      break

    case 2:
      console.warn("Location information is not available")
      user_error_str = "Could not get your location information."
      notify(user_error_str, "toast-info")
      break

    case 3:
      console.warn("Request timeout")
      user_error_str = `Request timeout. Could not resolve your location within ${geo_optional_args.timeout / 60000} minutes`
      notify(user_error_str, "toast-info")
      break

    default:
      console.error("An unknown error occurred", error.message)
      user_error_str = "An unknown error occurred"
      notify(user_error_str, "toast-error")
      break
  }
}


export function watchLocation(coords, trailTotalDistance) {
  trailCoords = coords
  totalDistance = trailTotalDistance

  if (isWatching) {
    console.log("Already started watch")
    notify("GPS Already Started!", "toast-info")
    return
  }

  geolocation = navigator.geolocation

  if (!geolocation) {
    console.log("Browser does not support geolocation")
    notify("Your Browser Does Not Support Location Services.", "toast-error")
    return
  }

  followDirectionModalScrim.classList.add('is-open')
  followDirectionModal.classList.add('is-open')
}


function handleCoords(coords) {
  if (checkAccuracy(coords)) {
    latestCoords = coords

    routeNavigation(coords)

    const currentCoords = [coords.lat, coords.long]

    currentLocationMarker.setLatLng(currentCoords)
    accuracyCircle.setLatLng(currentCoords)
    accuracyCircle.setRadius(coords.accuracy)

    map.panTo(currentCoords)
  }

  return
}


function checkAccuracy(coords) {
  return coords.accuracy <= MAX_ACCURACY
}


function routeNavigation(coords) {
  if (isCompleted) return

  const nearestObject = findNearestTrailPoint(coords)

  // User is away from the recorded trail.
  if (nearestObject.closestDistance > OFF_ROUTE_THRESHOLD) {

    // If an online route already exists, monitor deviation from it.
    if (isOnlineRouting && onlineRouteCoords.length > 1) {
      handleOnlineRouteDeviation(coords)
    } else {
      onlineRouting()
    }

    return
  }

  // User has returned to the recorded trail.
  if (isOnlineRouting || onlineRouteLine) {
    clearOnlineRoute()
  }

  onlineDeviationCount = 0

  if (!isFollowing) {
    isFollowing = true
    isApproaching = false
    followStartTime = Date.now()
  }

  const startPoint = trailCoords[0]
  const endPoint = trailCoords[trailCoords.length - 1]

  if (isFollowing && !isCompleted) {
    const endTarget = directionValue === 'forward'
      ? endPoint
      : startPoint

    const distanceToDestination = haversineDistance(coords, endTarget)

    const isOnRoute = offlineRouting(coords, nearestObject)

    if (
      isOnRoute &&
      distanceToDestination <= COMPLETION_THRESHOLD
    ) {
      completeTrail()
    }
  }
}


function offlineRouting(coord, nearestObject) {
  console.log(`Nearest coordinates distance: ${nearestObject.closestDistance}`)

  if (nearestObject.closestDistance > OFF_ROUTE_THRESHOLD) {
    if (!isOffRoute) {
      isOffRoute = true

      if ('vibrate' in navigator) {
        navigator.vibrate([100, 30, 100, 30, 100])
      }

      console.log('User is off route')

      notify(
        "Your Are Drifting Away From Your Intended Route",
        "toast-info"
      )
    }

    return false
  }

  isOffRoute = false

  if (!hasNavigationStarted) {
    navigationStartIndex = nearestObject.closestIndex

    navigationDistance = calculateDistanceCovered(
      navigationStartIndex,
      navigationCoords.length - 1
    )

    hasNavigationStarted = true
    nextNotificationDistance = getNotificationInterval()
  }

  currentTrailIndex = nearestObject.closestIndex

  updateTrailDisplay()

  console.log('User is in acceptable range')

  let distanceCovered = calculateDistanceCovered(
    navigationStartIndex,
    currentTrailIndex
  )

  console.log("Distance covered:", distanceCovered)

  let distanceRemaining = Math.max(
    0,
    navigationDistance - distanceCovered
  )

  let formattedDistanceCovered = formatDistance(distanceCovered)
  let formattedDistanceRemaining = formatDistance(distanceRemaining)

  let elapsedTime = (Date.now() - followStartTime) / 1000
  let averageSpeed = 0
  let estimatedTimeRemaining = null

  if (elapsedTime > 0 && distanceCovered > 0) {
    averageSpeed = distanceCovered / elapsedTime
  }

  if (averageSpeed > 0) {
    estimatedTimeRemaining = distanceRemaining / averageSpeed
  }

  let estimatedArrival = null

  if (estimatedTimeRemaining !== null) {
    estimatedArrival = formatDuration(estimatedTimeRemaining)
  }

  let interval = getNotificationInterval()

  if (
    nextNotificationDistance > 0 &&
    previousDistanceCovered < nextNotificationDistance &&
    distanceCovered >= nextNotificationDistance
  ) {
    console.log(`Crossed ${nextNotificationDistance}m milestone`)

    updateTrailProgress(
      distanceCovered,
      formattedDistanceCovered,
      formattedDistanceRemaining,
      estimatedArrival
    )

    nextNotificationDistance += interval
  }

  previousDistanceCovered = distanceCovered

  return true
}


// Handles the initial online-routing connection check and modal.
async function onlineRouting() {
  if (
    isOnlineRouting ||
    isTravelModalOpen ||
    isCheckingConnection ||
    isFetchingOnlineRoute ||
    isCompleted
  ) {
    return
  }

  // Avoid checking the connection on every GPS update.
  if (Date.now() - lastConnectionCheckAt < CONNECTION_CHECK_INTERVAL) {
    return
  }

  lastConnectionCheckAt = Date.now()
  isCheckingConnection = true

  try {
    const connectionAvailable = await checkInternetConnection()

    if (!connectionAvailable) {
      warnNoInternet()
      return
    }

    hasWarnedNoInternet = false

    isTravelModalOpen = true

    notify(
      "You are away from your recorded trail. Select your preferred transportation mode to get directions to the nearest point on the trail.",
      "toast-info"
    )

    travelModalScrim.classList.add('is-open')
    travelModal.classList.add('is-open')

  } finally {
    isCheckingConnection = false
  }
}


// Detects whether the user has deviated from the displayed online route.
async function handleOnlineRouteDeviation(coords) {
  const distanceFromOnlineRoute = findDistanceFromOnlineRoute(
    coords,
    onlineRouteCoords
  )

  console.log(
    `Distance from online route: ${distanceFromOnlineRoute.toFixed(2)}m`
  )

  if (distanceFromOnlineRoute <= ONLINE_ROUTE_DEVIATION_THRESHOLD) {
    onlineDeviationCount = 0
    return
  }

  onlineDeviationCount++

  console.log(
    `Online route deviation: ${onlineDeviationCount}/${ONLINE_DEVIATION_FIXES_REQUIRED}`
  )

  if (onlineDeviationCount < ONLINE_DEVIATION_FIXES_REQUIRED) {
    return
  }

  // Prevent repeated route requests.
  if (
    Date.now() - lastOnlineRouteRequestAt <
    ONLINE_ROUTE_REROUTE_COOLDOWN
  ) {
    return
  }

  onlineDeviationCount = 0

  const connectionAvailable = await checkInternetConnection()

  if (!connectionAvailable) {
    hasInternet = false
    warnNoInternet()
    return
  }

  hasWarnedNoInternet = false

  console.log("Online route deviation confirmed. Requesting a new route.")

  await requestOnlineRoute()
}


// Calculates the shortest distance between the user's location
// and any segment of the online route.
function findDistanceFromOnlineRoute(coords, routeCoords) {
  if (!routeCoords || routeCoords.length === 0) {
    return Infinity
  }

  if (routeCoords.length === 1) {
    return haversineDistance(coords, {
      lat: routeCoords[0][0],
      long: routeCoords[0][1]
    })
  }

  const earthRadius = 6371000
  const latitudeRadians = coords.lat * Math.PI / 180
  const longitudeScale = Math.cos(latitudeRadians)

  let minimumDistance = Infinity

  for (let i = 0; i < routeCoords.length - 1; i++) {
    const first = routeCoords[i]
    const second = routeCoords[i + 1]

    // Convert the segment endpoints into local metre coordinates.
    const ax = (first[1] - coords.long) *
      Math.PI / 180 * earthRadius * longitudeScale

    const ay = (first[0] - coords.lat) *
      Math.PI / 180 * earthRadius

    const bx = (second[1] - coords.long) *
      Math.PI / 180 * earthRadius * longitudeScale

    const by = (second[0] - coords.lat) *
      Math.PI / 180 * earthRadius

    const dx = bx - ax
    const dy = by - ay

    const segmentLengthSquared = dx * dx + dy * dy

    let t = 0

    if (segmentLengthSquared > 0) {
      t = -(ax * dx + ay * dy) / segmentLengthSquared
      t = Math.max(0, Math.min(1, t))
    }

    const nearestX = ax + t * dx
    const nearestY = ay + t * dy

    const distance = Math.hypot(nearestX, nearestY)

    if (distance < minimumDistance) {
      minimumDistance = distance
    }
  }

  return minimumDistance
}


// Checks connectivity and updates the cached connection state.
async function checkInternetConnection() {
  if (!navigator.onLine) {
    hasInternet = false
    return false
  }

  const connectionAvailable = await hasActiveConnection()

  hasInternet = connectionAvailable

  return connectionAvailable
}


// Warn only once during a continuous internet outage.
function warnNoInternet() {
  if (hasWarnedNoInternet) return

  hasWarnedNoInternet = true

  notify(
    "No internet connection is available. GPS tracking will continue, but you must find your way back to your recorded trail yourself.",
    "toast-info"
  )
}


// Removes the online route and resets its associated state.
function clearOnlineRoute() {
  if (onlineRouteLine) {
    map.removeLayer(onlineRouteLine)
    onlineRouteLine = null
  }

  onlineRouteCoords = []
  onlineTargetIndex = null
  isOnlineRouting = false
  onlineDeviationCount = 0
}


// Initializes the map and its trail layers.
function initOnes() {
  polylineCoords = []

  trailCoords.forEach(coord => {
    polylineCoords.push([coord.lat, coord.long])
  })
  if (map) {
  [
    completedTrail,
    remainingTrail,
    startLocationMarker,
    endLocationMarker,
    currentLocationMarker,
    accuracyCircle
  ].forEach(layer => {
    if (layer && map.hasLayer(layer)) {
      map.removeLayer(layer)
    }
  })
  }

  if (!map) {
    map = window.L.map('trailDetailMap').setView([0, 0], 15)

    window.L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; <a href="http://www.openstreetmap.org/copyright">OpenStreetMap</a>'
    }).addTo(map)
  }

  completedTrail = window.L.polyline([], trailDoneStyle).addTo(map)

  remainingTrail = window.L.polyline(
    polylineCoords,
    trailRemainingStyle
  ).addTo(map)

  startLocationMarker = window.L.marker(polylineCoords[0], {
    icon: startIcon,
    title: 'Start (A)'
  }).addTo(map)

  endLocationMarker = window.L.marker(
    polylineCoords[polylineCoords.length - 1],
    {
      icon: endIcon,
      title: 'End (B)'
    }
  ).addTo(map)

  currentLocationMarker = window.L.marker([0, 0], {
    icon: userIcon,
    zIndexOffset: 1000
  }).addTo(map)

  accuracyCircle = window.L.circle([0, 0], {
    radius: 0,
    ...accuracyCircleStyle
  }).addTo(map)
}


function updateTrailDisplay() {
  const completedCoords = navigationCoords
    .slice(navigationStartIndex, currentTrailIndex + 1)
    .map(coord => [coord.lat, coord.long])

  const remainingCoords = navigationCoords
    .slice(currentTrailIndex)
    .map(coord => [coord.lat, coord.long])

  completedTrail.setLatLngs(completedCoords)
  remainingTrail.setLatLngs(remainingCoords)
}


function findNearestTrailPoint(coords) {
  let closestDistance = Infinity
  let closestIndex = -1

  for (let i = 0; i < navigationCoords.length; i++) {
    let distance = haversineDistance(coords, navigationCoords[i])

    if (distance < closestDistance) {
      closestDistance = distance
      closestIndex = i
    }
  }

  return {
    closestIndex,
    closestDistance
  }
}


function getNotificationInterval() {
  if (navigationDistance < 200) return 0
  if (navigationDistance < 500) return 100
  if (navigationDistance < 1000) return 250
  if (navigationDistance < 5000) return 500

  return 1000
}


function calculateDistanceCovered(startIndex, currentIndex) {
  let total = 0

  if (currentIndex < startIndex) {
    return previousDistanceCovered
  }

  if (startIndex === currentIndex) {
    return total
  }

  for (let i = startIndex + 1; i <= currentIndex; i++) {
    let previous = navigationCoords[i - 1]
    let next = navigationCoords[i]

    total += haversineDistance(previous, next)
  }

  return total
}


function formatDuration(seconds) {
  let hours = Math.floor(seconds / 3600)
  let minutes = Math.ceil((seconds % 3600) / 60)

  if (minutes === 60) {
    hours++
    minutes = 0
  }

  if (hours > 0 && minutes > 0) {
    return `${hours} hr ${minutes} min`
  }

  if (hours > 0) {
    return `${hours} hr`
  }

  return `${minutes} min`
}


function formatDistance(metres) {
  if (metres >= 1000) {
    let kilometres = metres / 1000
    return `${Number(kilometres.toFixed(1))} km`
  }

  return `${Math.round(metres)} m`
}


function updateTrailProgress(coveredMeters, coveredText, remaining, eta) {
  let [value, unit] = coveredText.split(' ')

  progressCovered.innerHTML = `${value}<span class="unit">${unit}</span>`

  progressRemaining.textContent = remaining
  progressEta.textContent = eta ?? "Calculating..."

  let progressPercentage = Math.min(
    100,
    Math.max(0, (coveredMeters / navigationDistance) * 100)
  )

  progressFill.style.width = `${progressPercentage}%`

  trailProgressNotice.classList.add('is-open')

  if (progressNoticeTimeout !== null) {
    clearTimeout(progressNoticeTimeout)
  }

  progressNoticeTimeout = setTimeout(() => {
    trailProgressNotice.classList.remove('is-open')
    progressNoticeTimeout = null
  }, 15000)
}


function completeTrail() {
  if (isCompleted) return

  isCompleted = true
  isFollowing = false
  isApproaching = false
  isOnlineRouting = false
  hasNavigationStarted = false

  clearOnlineRoute()
  isNavigationActive = false
  isPaused = false

  updateFollowControls()

  geolocation.clearWatch(watchID)

  watchID = null
  isWatching = false

  notify("You have reached your destination!", "toast-success")

  updateTrailProgress(
    navigationDistance,
    formatDistance(navigationDistance),
    formatDistance(0),
    "Completed"
  )
}


// Actual internet reachability check.
async function hasActiveConnection() {
  try {
    const response = await fetch('https://www.google.com/generate_204', {
      mode: 'no-cors',
      cache: 'no-cache'
    })

    return true

  } catch (error) {
    return false
  }
}


// Requests a new route using the currently selected transport mode.
// This function is also used for automatic rerouting.
async function requestOnlineRoute() {
  if (
    isFetchingOnlineRoute ||
    isCompleted ||
    !latestCoords
  ) {
    return
  }

  if (!navigationCoords || navigationCoords.length === 0) {
    notify("No trail coordinates available.", "toast-error")
    return
  }

  const profile = navigationProfile[navigationModeValue]

  if (!profile) {
    notify("Please select a valid transportation mode.", "toast-error")
    return
  }

  const nearestObject = findNearestTrailPoint(latestCoords)

  if (nearestObject.closestIndex === -1) {
    notify("Could not find a suitable point on the trail.", "toast-error")
    return
  }

  const requestCoords = { ...latestCoords }

  onlineTargetIndex = nearestObject.closestIndex

  const destination = navigationCoords[onlineTargetIndex]

  const params = new URLSearchParams({
    start_coordinates: `${requestCoords.long},${requestCoords.lat}`,
    end_coordinates: `${destination.long},${destination.lat}`,
    profile
  })

  isFetchingOnlineRoute = true
  lastOnlineRouteRequestAt = Date.now()
  const requestSession = navigationSessionId

  try {
    const response = await fetch(
      `https://talon-trace-proxy.vercel.app/get_route?${params}`
    )

    const routeData = await response.json()
    if (
      requestSession !== navigationSessionId ||
      !isNavigationActive ||
      isPaused
  ) {
  return
    }

    if (!response.ok) {
      throw new Error(
        routeData.detail?.error || "Unable to retrieve route."
      )
    }

    if (
      !routeData.features ||
      routeData.features.length === 0 ||
      !routeData.features[0].geometry?.coordinates
    ) {
      throw new Error("The routing service returned an invalid route.")
    }

    const routeCoords = routeData.features[0].geometry.coordinates
      .map(coord => [coord[1], coord[0]])

    // The user may have returned to the recorded trail
    // while the online request was still processing.
    if (
      latestCoords &&
      findNearestTrailPoint(latestCoords).closestDistance <= OFF_ROUTE_THRESHOLD
    ) {
      console.log("Online route response ignored. User has returned to the trail.")
      return
    }

    // Replace the old route only after the new route is successfully received.
    if (onlineRouteLine) {
      map.removeLayer(onlineRouteLine)
    }

    onlineRouteCoords = routeCoords

    onlineRouteLine = window.L.polyline(routeCoords, {
      color: "#D6A84B",
      weight: 5,
      opacity: 0.9
    }).addTo(map)

    map.fitBounds(onlineRouteLine.getBounds())

    isOnlineRouting = true
    hasInternet = true
    hasWarnedNoInternet = false
    onlineDeviationCount = 0

    console.log("Online target:", destination)
    console.log("Online route:", routeData)

  } catch (error) {
    console.error("Online routing error:", error)

    hasInternet = false

    // Keep the previous online route visible if one exists.
    notify(
      error.message || "Could not retrieve online route.",
      "toast-error"
    )

  } finally {
    isFetchingOnlineRoute = false
  }
}


function getSelectedNavigationMode(event) {
  let element = event.target

  if (!element) return

  let clickedElement = element.closest('#navigationModeOption')

  if (!clickedElement) return

  const selectedElement = travelModal.querySelector('.selected')

  if (selectedElement) {
    selectedElement.classList.remove('selected')
  }

  clickedElement.parentElement.classList.add('selected')

  navigationModeValue = clickedElement.value
}

function updateFollowControls() {
  if (!followControls) return

  if (!isNavigationActive) {
    followControls.dataset.state = 'idle'
    return
  }

  if (isPaused) {
    followControls.dataset.state = 'paused'
    return
  }

  followControls.dataset.state = 'following'
}

function pauseNavigation() {
  if (!isNavigationActive || isPaused) return

  if (watchID !== null) {
    geolocation.clearWatch(watchID)
  }

  watchID = null
  isWatching = false
  isPaused = true

  updateFollowControls()

  notify(
    "Navigation paused. Your progress has been saved for this session.",
    "toast-info"
  )
}


function resumeNavigation() {
  if (!isNavigationActive || !isPaused) return

  if (!geolocation) {
    notify(
      "Location services are unavailable.",
      "toast-error"
    )
    return
  }

  watchID = geolocation.watchPosition(
    success_callback,
    error_callback,
    geo_optional_args
  )

  isWatching = true
  isPaused = false

  updateFollowControls()

  notify(
    "Navigation resumed.",
    "toast-success"
  )
}

function closeStopNavigationModal() {
  stopNavigationModalScrim.classList.remove('is-open')
  stopNavigationModal.classList.remove('is-open')
}


function stopNavigation() {
  // Stop GPS tracking.
  if (watchID !== null && geolocation) {
    geolocation.clearWatch(watchID)
  }

  watchID = null
  isWatching = false

  // Invalidate any online route request still processing.
  navigationSessionId++

  // Close any open navigation-related modals.
  closeStopNavigationModal()

  travelModalScrim.classList.remove('is-open')
  travelModal.classList.remove('is-open')
  isTravelModalOpen = false

  followDirectionModalScrim.classList.remove('is-open')
  followDirectionModal.classList.remove('is-open')

  // Remove temporary online route.
  clearOnlineRoute()

  // Reset navigation state.
  isNavigationActive = false
  isPaused = false
  isFollowing = false
  isApproaching = false
  isCompleted = false
  isOffRoute = false

  hasNavigationStarted = false
  hasSelectedNavigationMode = false
  hasInternet = false
  hasWarnedNoInternet = false

  navigationStartIndex = 0
  currentTrailIndex = 0
  navigationDistance = 0
  previousDistanceCovered = 0
  nextNotificationDistance = 0

  followStartTime = null
  latestCoords = null

  onlineTargetIndex = null
  onlineDeviationCount = 0
  lastConnectionCheckAt = 0
  lastOnlineRouteRequestAt = 0

  // Reset the displayed trail progress.
  if (completedTrail) {
    completedTrail.setLatLngs([])
  }

  if (remainingTrail && polylineCoords) {
    remainingTrail.setLatLngs(polylineCoords)
  }

  // Remove the temporary user marker and accuracy circle.
  if (map && currentLocationMarker && map.hasLayer(currentLocationMarker)) {
    map.removeLayer(currentLocationMarker)
  }

  if (map && accuracyCircle && map.hasLayer(accuracyCircle)) {
    map.removeLayer(accuracyCircle)
  }

  // Hide the progress notification.
  trailProgressNotice.classList.remove('is-open')

  if (progressNoticeTimeout !== null) {
    clearTimeout(progressNoticeTimeout)
    progressNoticeTimeout = null
  }

  updateFollowControls()

  notify(
    "Navigation stopped.",
    "toast-info"
  )
}


confirmFollowDirectionBtn.addEventListener('click', () => {
  hasNavigationStarted = false
  isOffRoute = false
  navigationStartIndex = 0
  navigationDistance = 0
  previousDistanceCovered = 0
  nextNotificationDistance = 0

  isFollowing = false
  isApproaching = true
  isCompleted = false
  isOnlineRouting = false
  isTravelModalOpen = false
  hasInternet = false
  hasSelectedNavigationMode = false

  hasWarnedNoInternet = false
  lastConnectionCheckAt = 0
  lastOnlineRouteRequestAt = 0
  onlineDeviationCount = 0

  latestCoords = null
  onlineTargetIndex = null
  onlineRouteCoords = []

  if (onlineRouteLine) {
    map.removeLayer(onlineRouteLine)
    onlineRouteLine = null
  }

  let checkedElement = document.querySelector(
    'input[name="trailDirection"]:checked'
  )

  directionValue = checkedElement.value

  navigationCoords = [...trailCoords]

  if (directionValue === 'reverse') {
    navigationCoords.reverse()
  }

  initOnes()
  isNavigationActive = true
  isPaused = false
  navigationSessionId++

  watchID = geolocation.watchPosition(
    success_callback,
    error_callback,
    geo_optional_args
  )

  isWatching = true
  updateFollowControls()

  followDirectionModalScrim.classList.remove('is-open')
  followDirectionModal.classList.remove('is-open')
})


cancelFollowDirectionBtn.addEventListener('click', () => {
  followDirectionModalScrim.classList.remove('is-open')
  followDirectionModal.classList.remove('is-open')
})


closeTrailProgressBtn.addEventListener('click', () => {
  trailProgressNotice.classList.remove('is-open')

  if (progressNoticeTimeout !== null) {
    clearTimeout(progressNoticeTimeout)
    progressNoticeTimeout = null
  }
})


travelOptions.addEventListener('click', event => {
  getSelectedNavigationMode(event)
})


navigationModeCancelBtn.addEventListener('click', () => {
  stopNavigation()
})


navigationModeContinueBtn.addEventListener('click', async () => {
  travelModalScrim.classList.remove('is-open')
  travelModal.classList.remove('is-open')

  isTravelModalOpen = false
  hasSelectedNavigationMode = true

  await requestOnlineRoute()
})

followPauseBtn.addEventListener('click', () => {
  pauseNavigation()
})


followResumeBtn.addEventListener('click', () => {
  resumeNavigation()
})


followStopBtn.addEventListener('click', () => {
  stopNavigationModalScrim.classList.add('is-open')
  stopNavigationModal.classList.add('is-open')
})


cancelStopNavigationBtn.addEventListener('click', () => {
  closeStopNavigationModal()
})


stopNavigationModalScrim.addEventListener('click', () => {
  closeStopNavigationModal()
})


confirmStopNavigationBtn.addEventListener('click', () => {
  stopNavigation()
})