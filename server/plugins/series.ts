// Moves every series' queue along: scripts two at a time, then filming one video after another.
export default defineNitroPlugin(() => {
  const timer = setInterval(tickAll, 4000)
  timer.unref?.()
})
