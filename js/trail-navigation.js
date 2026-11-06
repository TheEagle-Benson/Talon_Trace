import { haversineDistance } from "./gps.js"

import { notify } from "./utils.js"



const TRAILHEAD_THRESHOLD = 30
const MAX_DISTANCE = 10
const MAX_ACCURACY = 20
const OFF_ROUTE_THRESHOLD = 20

const geo_optional_args = {
  enableHighAccuracy: true,
  timeout: 120000,
  maximumAge: 0
}

const followDirectionModalScrim = document.querySelector('#followDirectionModalScrim')
const followDirectionModal = document.querySelector('#followDirectionModal')
const followDirectionTrailName = document.querySelector('#followDirectionTrailName')
const directionForward = document.querySelector('#directionForward')
const directionReverse = document.querySelector('#directionReverse')
const cancelFollowDirectionBtn = document.querySelector('#cancelFollowDirectionBtn')
const confirmFollowDirectionBtn = document.querySelector('#confirmFollowDirectionBtn')
const actionContainer = document.querySelector('#action-btn-container')
const directionContainer = document.querySelector('.direction-picker')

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


export function watchLocation(coords) {
  trailCoords = coords 
  if (isWatching) {
    console.log("already started watch")
    notify("GPS Already Started!", "toast-info")
    return
  }
  geolocation = navigator.geolocation
  if (!geolocation) {
    console.log("browser does not support geolocation")
    notify("Your Browser Does Not Support Location Services.", "toast-error")
    return 
  }

  
  followDirectionModalScrim.classList.add('is-open')
  followDirectionModal.classList.add('is-open')
  }


function handleCoords(coords) {
  if (checkAccuracy(coords)) {
    routeNavigation(coords)
    currentLocationMarker.setLatLng([coords.lat, coords.long])
    map.panTo([coords.lat, coords.long])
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
  let startPoint = trailCoords[0]
  let endPoint = trailCoords[trailCoords.length - 1]
  let targetPoint = directionValue === 'forward' ? startPoint : endPoint

  let distanceToTarget = haversineDistance(coords, targetPoint)

  if (!isFollowing && distanceToTarget <= TRAILHEAD_THRESHOLD) {
    isFollowing = true 
    isApproaching = false
  }

  if (isFollowing) {
    offlineRouting(coords)
  }
}

function offlineRouting(coords) {
  currentTrailIndex = 0
  let nearestObject = findNearestTrailPoint(coords)
  currentTrailIndex = nearestObject.closestIndex
  if (nearestObject.closestDistance > OFF_ROUTE_THRESHOLD) {
    if (!isOffRoute) {
      isOffRoute = true
      if ('vibrate' in navigator) {
        navigator.vibrate([100, 30, 100, 30, 100])
            }
      console.log('user is off route')
      notify("Your Are Drifting Away From Your Intended Route", "toast-info")
    } 
    
  } else {
      isOffRoute = false
      console.log('user is in acceptable range')
  }
}

function initOnes() {
  polylineCoords = Array()
  trailCoords.forEach(coord => {
    polylineCoords.push([coord.lat, coord.long])
  })

   if (!map) {
     map = window.L.map('trailDetailMap').setView([0,0], 15)
    window.L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; <a href="http://www.openstreetmap.org/copyright">OpenStreetMap</a>'
    }).addTo(map);
  }
  window.L.polyline(polylineCoords, {
    color: "cyan", 
    weight: 4
  }).addTo(map)
  currentLocationMarker = window.L.marker([0,0]).addTo(map)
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

confirmFollowDirectionBtn.addEventListener('click', () => {
  let checkedElement = document.querySelector('input[name="trailDirection"]:checked')
  directionValue = checkedElement.value 
  navigationCoords = [...trailCoords]
  if (directionValue === 'reverse') {
    navigationCoords.reverse()
  }
  watchID = geolocation.watchPosition(success_callback, error_callback, geo_optional_args)
  isWatching = true
  isApproaching = true
  initOnes()
  followDirectionModalScrim.classList.remove('is-open')
  followDirectionModal.classList.remove('is-open')
})

cancelFollowDirectionBtn.addEventListener('click', () => {
  followDirectionModalScrim.classList.remove('is-open')
  followDirectionModal.classList.remove('is-open')
})
