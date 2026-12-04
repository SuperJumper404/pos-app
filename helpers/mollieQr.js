const qrProvider = (saved, active, bankMethods = []) =>
  (saved && saved.stripe ? saved.qrPaymentProvider : bankMethods.length ? 'mollie' : active) === 'mollie' ? 'mollie' : 'stripe'

const qrPaymentEndpoint = provider => provider === 'mollie'
  ? '/baseurl/api/v1/mollie/payments/qr-table'
  : '/baseurl/api/v1/stripe/payment-intents/qr-table'

let loader
function loadMollie() {
  if (window.Mollie && window.Mollie.Checkout) return Promise.resolve(window.Mollie)
  if (loader) return loader
  loader = new Promise((resolve, reject) => {
    const script = document.createElement('script')
    script.src = 'https://js.mollie.com/v2/mollie.js'
    script.async = true
    script.onload = () => window.Mollie && window.Mollie.Checkout
      ? resolve(window.Mollie) : reject(new Error('Paiement Mollie indisponible.'))
    script.onerror = () => { script.remove(); reject(new Error('Impossible de charger le paiement Mollie.')) }
    document.head.appendChild(script)
  }).catch(error => { loader = null; throw error })
  return loader
}

async function mountMollieCheckout(sdk, token, wallets, card, canSubmit) {
  const checkout = sdk.Checkout(token, { locale: 'fr-FR' })
  checkout.on('submit', event => {
    event.defer()
    if (canSubmit()) event.resolve()
    else event.reject()
  })
  const components = [
    checkout.create('express-component', { buttons: { paypal: { visibility: 'hidden' } } }),
    checkout.create('card-component'),
  ]
  const cleanup = () => Promise.allSettled(components.map(component => component.unmount()))
  try {
    await Promise.all([components[0].mount(wallets), components[1].mount(card)])
    return cleanup
  } catch (error) {
    await cleanup()
    throw error
  }
}

module.exports = { qrProvider, qrPaymentEndpoint, loadMollie, mountMollieCheckout }
