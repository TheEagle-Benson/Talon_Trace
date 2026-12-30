const devNoticeModalScrim = document.querySelector('#devNoticeModalScrim')
const devNoticeModal = document.querySelector('#devNoticeModal')
const closeDevNoticeModal = document.querySelector('#closeDevNoticeBtn')
const lookAroundBtn = document.querySelector('#continueDevNoticeBtn')




closeDevNoticeModal.addEventListener('click', () => {
  devNoticeModalScrim.classList.remove('is-open')
  devNoticeModal.classList.remove('is-open')
})

lookAroundBtn.addEventListener('click', () => {
  devNoticeModalScrim.classList.remove('is-open')
  devNoticeModal.classList.remove('is-open')
})


window.addEventListener('load', () => {
  devNoticeModalScrim.classList.add('is-open')
  devNoticeModal.classList.add('is-open')
})