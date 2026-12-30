const currentPageId = document.body.dataset.navId

document.querySelectorAll('.nav-btn').forEach(btn => {
  if (btn.dataset.navId == 'trails' && currentPageId === 'trailDetails') {
      btn.classList.toggle("is-active")
      btn.setAttribute('aria-current', 'page')
    return  }
  const isCurrent = btn.dataset.navId === currentPageId
  btn.classList.toggle("is-active", isCurrent)
  if (isCurrent) btn.setAttribute('aria-current', 'page')
  else btn.removeAttribute('aria-current')
})