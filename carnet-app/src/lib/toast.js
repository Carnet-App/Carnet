// A short message after something's added: what happened, and the one next step.
// toast('Le Syndicat added as an idea for Paris', { label: 'Put on a day', go: { tab: 'plan' } })
export function toast(text, action = null) {
  window.dispatchEvent(new CustomEvent('carnet:toast', { detail: { text, action, at: Date.now() } }));
}
