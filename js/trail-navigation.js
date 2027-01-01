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
let startLocationMarker
let endLocationMarker
let accuracyCircle
let completedTrail
let remainingTrail

function success_callback(position) {
  const {latitude, longitude, accuracy} = position.coords
  let coords = {lat: latitude, long: longitude, accuracy, timestamp: position.timestamp}
  handleCoords(coords)
}

function error_callback(error) {
  let user_error_str = ""
    switch (error.code) {
      case 1:
        console.warn("User denied location access")
        user_error_str = "You denied location access. Kindly allow location for this site."
        notify(user_error_str, "toast-error")
        break;
        case 2:
          console.warn("location information is not available")
          user_error_str = "Could not get your location information."
          notify(user_error_str, "toast-info")
          break;
        case 3:
          console.warn("Request timeout")
          user_error_str = `Request timeout. Could not resolve your location within ${geo_optional_args.timeout / 60000} minutes`
          notify(user_error_str, "toast-info")
          console.log(user_error_str)
          break;
        
        default:
          console.error("An unknown error occured", error.message)
          user_error_str = "An unknown error occurred"
          notify(user_error_str, "toast-error")
          console.log(user_error_str)
  }
}


export function watchLocation(coords, trailTotalDistance) {
  trailCoords = coords 
  totalDistance = trailTotalDistance
  if (isWatching) {
    console.log("already started watch")
    notify("GPS Already Started!", "toast-info")
    return
  }
  geolocation = navigator.geolocation
  if (!geolocation) {
    console.log("browser does not support geolocation")
    notify("Your Browser Does Not Support Location Services.","toast-error")
    return 
  }

  
  followDirectionModalScrim.classList.add('is-open')
  followDirectionModal.classList.add('is-open')
  }


function handleCoords(coords) {
  if (checkAccuracy(coords)) {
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
  if (coords.accuracy <= MAX_ACCURACY) {
    return true
  }
  return false
}

function routeNavigation(coords) {
  if (isCompleted) return

  let nearestObject = findNearestTrailPoint(coords)

  if (nearestObject.closestDistance > OFF_ROUTE_THRESHOLD) {
    onlineRouting()
    return
  }


  if (!isFollowing && nearestObject.closestDistance <= OFF_ROUTE_THRESHOLD) {
    isFollowing = true 
    isApproaching = false
    followStartTime = Date.now()
  }
  let startPoint = trailCoords[0]
  let endPoint = trailCoords[trailCoords.length - 1]
  if (isFollowing && !isCompleted) {
    let endTarget = directionValue === 'forward' ? endPoint : startPoint
    let distanceToDestination = haversineDistance(coords, endTarget)
    let isOnRoute = offlineRouting(coords, nearestObject)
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
    console.log('outer if condition in offlineRouting')
    if (!isOffRoute) {
      isOffRoute = true
      if ('vibrate' in navigator) {
        navigator.vibrate([100, 30, 100, 30, 100])
            }
      console.log('user is off route')
      notify("Your Are Drifting Away From Your Intended Route", "toast-info")
    } 
    return false 
    
  } else {
      isOffRoute = false
    if (!hasNavigationStarted) {
      navigationStartIndex = nearestObject.closestIndex
      navigationDistance = calculateDistanceCovered(navigationStartIndex, navigationCoords.length - 1)
      hasNavigationStarted = true
      nextNotificationDistance = getNotificationInterval()
    }

      currentTrailIndex = nearestObject.closestIndex
      updateTrailDisplay()
      console.log('user is in acceptable range')
      let distanceCovered = calculateDistanceCovered(navigationStartIndex, currentTrailIndex)
      console.log("Distance covered:", distanceCovered)
    let distanceRemaining = Math.max(0, navigationDistance - distanceCovered)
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
      updateTrailProgress(distanceCovered,
  formattedDistanceCovered,
  formattedDistanceRemaining,
  estimatedArrival
)

      nextNotificationDistance += interval
    }
    previousDistanceCovered = distanceCovered
    return true 
    }
}

async function onlineRouting() {
  if (!isFollowing && !hasInternet) {
    if (!navigator.onLine) {
      notify("You Data Seems To Be On But It Seems You Don't Have Data Bundle!", "toast-info")
      isFollowing = false
      isApproaching = false
      hasNavigationStarted = false

      geolocation.clearWatch(watchID)
      watchID = null
      isWatching = false
      return
    } else if (navigator.onLine && await hasActiveConnection()) {
      hasInternet = true
      notify("You Are Far From The Trail Starting Point, A Modal Will Open For You To Select Your Preferred Mode Of Navigation, If You Don't Want That Press Cancel", "toast-info")
      setTimeout(() => {
        travelModalScrim.classList.add('is-open')
        travelModal.classList.add('is-open')
      }, 3000)
    }
  }
}
  
function initOnes() {
  polylineCoords = []

  trailCoords.forEach(coord => {
    polylineCoords.push([coord.lat, coord.long])
  })

  if (!map) {
    map = window.L.map('trailDetailMap').setView([0, 0], 15)

    window.L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; <a href="http://www.openstreetmap.org/copyright">OpenStreetMap</a>'
    }).addTo(map)
  }

  // Trail progress lines
  completedTrail = window.L.polyline([], trailDoneStyle).addTo(map)

  remainingTrail = window.L.polyline(polylineCoords, trailRemainingStyle).addTo(map)

  // Start marker
  startLocationMarker = window.L.marker(polylineCoords[0], {
    icon: startIcon,
    title: 'Start (A)'
  }).addTo(map)

  // End marker
  endLocationMarker = window.L.marker(polylineCoords[polylineCoords.length - 1], {
    icon: endIcon,
    title: 'End (B)'
  }).addTo(map)

  // Current location marker
  currentLocationMarker = window.L.marker([0, 0], {
    icon: userIcon,
    zIndexOffset: 1000
  }).addTo(map)

  // GPS accuracy circle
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
  hasNavigationStarted = false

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

async function hasActiveConnection() {
  try {
    let res = await fetch('https://www.google.com/generate_204', {
      mode: 'no-cors',
      cache: 'no-cache'
    })
      return true
  } catch (error) {
    return false 
  }
}

function getSelectedNavigationMode(event) {
  let element = event.target
  console.log(element)
  if (!element) {
    return 
  }
  let clickedElement = element.closest('#navigationModeOption')
  if (!clickedElement) return
  travelModal.querySelector('.selected').classList.remove('selected')
  clickedElement.parentElement.classList.add('selected')
  navigationModeValue = clickedElement.value
}

async function getRouteFromOpenRouter() {
  let response = await fetch(`https://talon-trace-proxy.vercel.app/get_route?start_coordinates=${"-0.208816,5.723508"}&end_coordinates=${"-0.24978,5.60808"}&profile=foot-walking`)
  let geojsonObject = await response.json()
  console.log(response)
  console.log(geojsonObject)
}

confirmFollowDirectionBtn.addEventListener('click', () => {
  hasNavigationStarted = false
  isOffRoute = false
  navigationStartIndex = 0
  navigationDistance = 0
  let checkedElement = document.querySelector('input[name="trailDirection"]:checked')
  directionValue = checkedElement.value 
  navigationCoords = [...trailCoords]
  previousDistanceCovered = 0
  if (directionValue === 'reverse') {
    navigationCoords.reverse()
  }
  initOnes()
  watchID = geolocation.watchPosition(success_callback, error_callback, geo_optional_args)
  isWatching = true
  isApproaching = true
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

travelOptions.addEventListener('click', (event) => {
  getSelectedNavigationMode(event)
})

navigationModeCancelBtn.addEventListener('click', () => {
  travelModalScrim.classList.remove('is-open')
  travelModal.classList.remove('is-open')
  isFollowing = false
  isApproaching = false
  hasNavigationStarted = false
  geolocation.clearWatch(watchID)
  watchID = null
  isWatching = false
})

navigationModeContinueBtn.addEventListener('click', () => {
  travelModalScrim.classList.remove('is-open')
  travelModal.classList.remove('is-open')

  getRouteFromOpenRouter()
})

await getRouteFromOpenRouter()