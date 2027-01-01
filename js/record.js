import {geo_optional_args, success_callback, error_callback, matrixList, filteredCoords, updateTrailsCallback, updateUi, updateGpsReady } from './gps.js';
import { calculateTotalDistance, calculateTotalElapsedTime, formatTime, notify, enableStoragePersistence } from './utils.js';
import { saveTrail } from './db.js';
import {
  startIcon,
  endIcon,
  userIcon,
  accuracyCircleStyle,
  trailLineStyle
} from './markers.js'

let watchID = null
let isWatching = false
let map
let trail
let totalDistanceInMeters = 0
let trailStartTime = 0
let startTime = 0
let endTime = 0
let elapsedTimeBeforePaused = 0
let totalElapsedTime = 0
let durationIntervalID = null
let lastFixIntervalID = null
let durationSegmentsArray = null
let currentPosMarker
let startPosMarker
let endPosMarker
let accuracyCircle

const States = Object.freeze({
  RECORDING: "RECORDING",
  PAUSED: "PAUSED",
  IDLE: "IDLE"
})

const startTrailBtn = document.querySelector("#startTrailBtn")
const pauseResumeBtn = document.querySelector("#pauseTrailBtn")
const endTrailBtn = document.querySelector("#endTrailBtn")
const recordSheet = document.querySelector("#recordSheet")
const distanceValueDisplay = document.querySelector("#recordDistanceValue")
const recordedPointsDisplay = document.querySelector("#recordPointsValue")
const recordDurationDisplay = document.querySelector("#recordDurationValue")
const recordAccuracyDisplay = document.querySelector("#recordAccuracyValue")
const recordLastFixDisplay = document.querySelector("#recordLastFix")
const recordingStatus = document.querySelector("#recordStatusPill")
const saveTrailModal = document.querySelector("#saveTrailModal")
const saveTrailModalScrim = document.querySelector("#saveTrailModalScrim")
const saveTrailForm = document.querySelector("#saveTrailForm")
const trailNameInput = document.querySelector("#trailNameInput")
const trailNotesInput = document.querySelector("#trailNotesInput")
const cancelSaveTrailBtn = document.querySelector("#cancelSaveTrailBtn")
const confirmSaveTrailBtn = document.querySelector("#confirmSaveTrailBtn")
const discardTrailBtn = document.querySelector("#discardTrailBtn")
const trailSummary = document.querySelector(".save-trail-modal__subtitle")
const bottomNavContainer = document.querySelector(".bottom-nav")


let engineState = States.IDLE

function startWatch() {
  let geolocation = navigator.geolocation
  if (!geolocation) {
    console.warn('Your browser does not support geolocation.')
    return
  }
  if (isWatching && watchID !== null) {
    return
  }
   watchID = geolocation.watchPosition(success_callback, error_callback, geo_optional_args)
}

function startNewTrail() {
  restDefault()
  startWatch()
}

function stopWatch() {
  let geolocation = navigator.geolocation
  if (!geolocation) {
    console.warn('Your browser does not support geolocation.')
    return
  }
  if (engineState === States.IDLE) {
    return
  }
  endTime = Date.now()
  trailSummary.textContent = `${(calculateTotalDistance(filteredCoords) / 1000).toFixed(2)}km . ${filteredCoords.length} points . ${durationSegmentsArray[0]}h ${durationSegmentsArray[1]}m ${durationSegmentsArray[2]}s`
  openModal()
}

function pauseWatch() {
  let geolocation = navigator.geolocation
  if (!geolocation) {
    console.warn('Your browser does not support geolocation.')
    return
  }
  if (!isWatching && watchID === null) {
    return
  }
  if (durationIntervalID !== null) {
      clearInterval(durationIntervalID)
      durationIntervalID = null
  }
  if (lastFixIntervalID !== null) {
      clearInterval(lastFixIntervalID)
      lastFixIntervalID = null
  }
  geolocation.clearWatch(watchID)
  elapsedTimeBeforePaused += (Date.now() - startTime)
  engineState = States.PAUSED
  isWatching = false
  watchID = null
  pauseResumeBtn.innerHTML = `<svg width="20" height="20" viewBox="0 0 24 24" fill="none"><path d="M7 6v12l10-6z" fill="currentColor" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></svg>`
  console.log("Paused...")
}

function resumeWatch() {
  console.log("Resumed...")
  startTime = Date.now()
  engineState = States.RECORDING
  isWatching = true
  pauseResumeBtn.innerHTML = `<svg width="20" height="20" viewBox="0 0 24 24" fill="none"><rect x="6" y="5" width="4" height="14" rx="1" fill="currentColor"/><rect x="14" y="5" width="4" height="14" rx="1" fill="currentColor"/></svg>`
  startWatch()
  durationIntervalID = setInterval(calculateDuration, 1000)
  lastFixIntervalID = setInterval(updateLastFix, 1000)
}

function plotCoords() {
  map = window.L.map('map').setView([0,0], 15)
  window.L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19,
    attribution: '&copy; <a href="http://www.openstreetmap.org/copyright">OpenStreetMap</a>'
}).addTo(map);


trail = L.polyline([], trailLineStyle).addTo(map)

currentPosMarker = window.L.marker([0,0], { icon: userIcon,  zIndexOffset: 1000 }).addTo(map);

startPosMarker = window.L.marker([0,0], { icon: startIcon, zIndexOffset: 500, title: 'Start (A)' }).addTo(map);

accuracyCircle = L.circle([0,0], {
  radius: 0,
  ...accuracyCircleStyle
}).addTo(map)

endPosMarker = window.L.marker([0, 0], {
  icon: endIcon,
  zIndexOffset: 500,
  title: 'End (B)'
})
}

function plotEndMarker() {
  if (matrixList.length === 0) {
    console.warn("No recorded coordinates available for end marker.")
    return
  }

  const lastCoords = matrixList[matrixList.length - 1]

  endPosMarker.setLatLng(lastCoords).addTo(map)

  map.removeLayer(currentPosMarker)
  map.removeLayer(accuracyCircle)
}

function updateTrail() {
  trail.setLatLngs(matrixList)
  if (matrixList.length > 0) {
  let currCoords = matrixList[matrixList.length - 1]
  currentPosMarker.setLatLng(currCoords)
  startPosMarker.setLatLng(matrixList[0])
  accuracyCircle.setLatLng(currCoords)
  accuracyCircle.setRadius(getCurrentAccuracy())
  map.panTo(currCoords)
}

console.log('Drawn')
}

function getCurrentAccuracy() {
  let accuracy = 0
  if (filteredCoords.length === 0) {
    return accuracy
  }
  
  if (filteredCoords.length === 1) {
   return accuracy = filteredCoords[0].accuracy
  }
  return accuracy = filteredCoords[filteredCoords.length - 1].accuracy
}

function calculateLastFix(){
  let lastFix = 0
  if (filteredCoords.length === 0) {
      return lastFix
    }
  
  let coordsTimestamp = filteredCoords[filteredCoords.length - 1].timestamp
     lastFix = Math.floor((Date.now() - coordsTimestamp) / 1000)
    return lastFix
}

function updateUI() {
  let pointsRecorded = filteredCoords.length
  let distance = (calculateTotalDistance(filteredCoords) / 1000).toFixed(2)
  let accuracy = getCurrentAccuracy().toFixed(2)
  recordedPointsDisplay.textContent = pointsRecorded
  distanceValueDisplay.innerHTML = `${distance}<span class="unit">km</span>`
  recordAccuracyDisplay.textContent = `${accuracy}m`
}

function calculateDuration() {
  durationSegmentsArray = calculateTotalElapsedTime(elapsedTimeBeforePaused,startTime, Date.now())
  let duration = formatTime(durationSegmentsArray)
  recordDurationDisplay.textContent = duration
}

function updateLastFix() {
  let lastFix = calculateLastFix()
  recordLastFixDisplay.textContent = `Last fix ${lastFix}s ago`
}

function openModal() {
  if (saveTrailModalScrim) { saveTrailModalScrim.classList.add('is-open')
  }
  
  if (saveTrailModal) { saveTrailModal.classList.add('is-open')
  }
}

function closeModal() {
  if (saveTrailModalScrim) { saveTrailModalScrim.classList.remove('is-open')
  }
  
  if (saveTrailModal) { saveTrailModal.classList.remove('is-open')
  }
}

function createObject() {
  totalDistanceInMeters = calculateTotalDistance(filteredCoords)
  totalElapsedTime = calculateTotalElapsedTime(elapsedTimeBeforePaused, startTime, endTime)
  
  return {
    start_time: trailStartTime,
    end_time: endTime,
    total_distance: totalDistanceInMeters,
    point_count: filteredCoords.length,
    is_favorite: false,
    created_at: Date.now(),
    coords: filteredCoords
  }

}

function restDefault() {
  elapsedTimeBeforePaused = 0
  totalElapsedTime = 0
  totalDistanceInMeters = 0
  trailStartTime = 0
  endTime = 0
  filteredCoords.length = 0
  recordedPointsDisplay.textContent = 0
  recordLastFixDisplay.textContent = `Last fix 0s ago`
  recordDurationDisplay.textContent = '00:00:00'
  recordAccuracyDisplay.textContent = '0m'
  distanceValueDisplay.innerHTML = `0<span class="unit">km</span>`
  pauseResumeBtn.innerHTML = `<svg width="20" height="20" viewBox="0 0 24 24" fill="none"><rect x="6" y="5" width="4" height="14" rx="1" fill="currentColor"/><rect x="14" y="5" width="4" height="14" rx="1" fill="currentColor"/></svg>`
  console.log("Paused...")
}

function checkGpsReady(gpsReadyState) {
  if (gpsReadyState && engineState === States.IDLE) {
    trailStartTime = Date.now()
   startTime = trailStartTime
   engineState = States.RECORDING
   isWatching = true
   notify("Recording Engine Started!", "toast-info")
   recordSheet.setAttribute("data-state", engineState.toLowerCase())
  recordingStatus.classList.add("is-live")
  recordingStatus.innerHTML = '<span class="record-status__dot"></span> Recording'
   console.log("Recording...")
   durationIntervalID = setInterval(calculateDuration, 1000)
  lastFixIntervalID = setInterval(updateLastFix, 1000)
  }
  return 
}


updateGpsReady(checkGpsReady)
updateUi(updateUI)

startTrailBtn.addEventListener("click", (event) => {
  if (map) {
    map.remove()
  }
  updateTrailsCallback(updateTrail)
  plotCoords()
  startNewTrail()
})

endTrailBtn.addEventListener("click", (event) => {
  stopWatch()
   if (engineState === States.RECORDING) {
   pauseWatch()
   recordSheet.setAttribute("data-state", engineState.toLowerCase())
   recordingStatus.classList.remove("is-live")
   recordingStatus.innerHTML = '<span class="record-status__dot"></span> Paused'
 }
})

pauseResumeBtn.addEventListener("click", (event) => {
  if (engineState === States.PAUSED) {
    resumeWatch()
    recordSheet.setAttribute("data-state", engineState.toLowerCase())
    recordingStatus.classList.add("is-live")
  recordingStatus.innerHTML = '<span class="record-status__dot"></span> Recording'
    return 
  }
  if (engineState === States.RECORDING) {
    pauseWatch()
    startTime = 0
    recordSheet.setAttribute("data-state", engineState.toLowerCase())
    recordingStatus.classList.remove("is-live")
  recordingStatus.innerHTML = '<span class="record-status__dot"></span> Paused'
    return 
  }
})

confirmSaveTrailBtn.addEventListener("click", async (event) => {
  let geolocation = navigator.geolocation
  if (!geolocation) {
    console.warn('Your browser does not support geolocation.')
    return
  }
  event.preventDefault()
  let trailName = trailNameInput.value.trim()
  let trailNotes = trailNotesInput.value.trim() || " "
  
  if (!trailName) {
    console.log("Name field cannot be empty")
    notify("Enter the name to save trail with!", "toast-error")
    closeModal()
    return
  }
  let trailObjectDb = createObject()
  trailObjectDb.name = trailName
  trailObjectDb.notes = trailNotes
  trailNameInput.value = ""
  trailNotesInput.value = ""

  let returnValue = await saveTrail(trailObjectDb)
  if (returnValue.status === "success") {
    notify(returnValue.message, "toast-success")
    await enableStoragePersistence()
  }
  
  if (returnValue.status === "errror") {
    notify(returnValue.message, "toast-error")
    closeModal()
    return 
  }
  
  console.log(returnValue)
  if (durationIntervalID !== null) {
      clearInterval(durationIntervalID)
      durationIntervalID = null
    }
  if (lastFixIntervalID !== null) {
    clearInterval(lastFixIntervalID)
    lastFixIntervalID = null
  }
  if (watchID) {
    geolocation.clearWatch(watchID)
  }
  restDefault()
  engineState = States.IDLE
  isWatching = false
  watchID = null
  recordSheet.setAttribute("data-state", engineState.toLowerCase())
  recordingStatus.classList.remove("is-live")
  recordingStatus.innerHTML = '<span class="record-status__dot"></span> Not Recording'
   plotEndMarker()
  console.log("Not Recording...")
  console.log(trailObjectDb)
  
  closeModal()
})

cancelSaveTrailBtn.addEventListener("click", (event) => {
  closeModal()
})

discardTrailBtn.addEventListener("click", (event) => {
  if (durationIntervalID !== null) {
    clearInterval(durationIntervalID)
    durationIntervalID = null
  }

  if (lastFixIntervalID !== null) {
    clearInterval(lastFixIntervalID)
    lastFixIntervalID = null
  }
  restDefault()
  engineState = States.IDLE
  isWatching = false
  watchID = null
  recordSheet.setAttribute("data-state", engineState.toLowerCase())
  recordingStatus.classList.remove("is-live")
  recordingStatus.innerHTML = '<span class="record-status__dot"></span> Not Recording'
  map.removeLayer(currentPosMarker)
  map.removeLayer(accuracyCircle)
  closeModal()
  console.log("Not Recording...")
})