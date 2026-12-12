// Runs in the page's own world, where AH's Next.js router is. persistent-filters can't reach it
// from its isolated world, so it asks for a navigation here.
window.addEventListener("ahe-navigate", (e) => {
  const router = window.next?.router;
  if (router) router.push(e.detail);
  else location.assign(e.detail);
});
