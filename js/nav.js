const currentPageId = document.body.dataset.navId
console.log(currentPageId)

document.querySelectorAll('.nav-btn').forEach(btn => {
  console.log(btn)
  const isCurrent = btn.dataset.navId === currentPageId
  console.log(isCurrent)
  btn.classList.toggle("is-active", isCurrent)
  if (isCurrent) btn.setAttribute('aria-current', 'page')
  else btn.removeAttribute('aria-current')
})