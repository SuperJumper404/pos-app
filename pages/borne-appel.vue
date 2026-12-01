<template>
  <main class="board">
    <header class="board-header" :class="{ 'board-header--calling': announcement }">
      <div class="board-message" aria-live="polite" aria-atomic="true">
        <div v-if="announcement" :key="announcement.id + '/' + announcement.entered" class="board-call">
          <v-icon aria-hidden="true">mdi-bell-ring-outline</v-icon>
          <h1><span>Commande prête à retirer</span><strong>#{{ announcement.ordernumber }}</strong></h1>
        </div>
        <div v-else class="board-title">
          <v-icon aria-hidden="true">mdi-receipt-text-outline</v-icon>
          <h1>Suivi des commandes</h1>
        </div>
      </div>
      <button class="board-sound" type="button" :disabled="!soundSupported" @click="toggleSound">
        <v-icon small aria-hidden="true">{{ audioEnabled ? 'mdi-volume-high' : 'mdi-volume-off' }}</v-icon>
        {{ !soundSupported ? 'Son indisponible' : audioEnabled ? 'Couper le son' : 'Activer le son' }}
      </button>
    </header>
    <p v-if="offline" class="notice" role="status">Connexion interrompue · Actualisation en cours</p>
    <div class="lanes">
      <section v-for="lane in lanes" :key="lane.status" class="lane" :class="'lane--' + lane.tone" :aria-labelledby="'lane-title-' + lane.status">
        <header class="lane-header">
          <v-icon aria-hidden="true">{{ lane.icon }}</v-icon>
          <h2 :id="'lane-title-' + lane.status">{{ lane.title }}</h2>
          <span class="lane-count" :aria-label="counts[lane.status] + ' commandes'">{{ counts[lane.status] }}</span>
        </header>
        <ul v-if="counts[lane.status]" class="lane-orders">
          <li v-for="order in visible(lane.status)" :key="order.id" :class="{ 'lane-order--called': lane.status === 3 && announcement && order.id === announcement.id }">
            #{{ order.ordernumber }}
          </li>
        </ul>
        <p v-else class="lane-empty">Aucune commande</p>
        <p v-if="counts[lane.status] > pageSize" class="lane-pagination">Page {{ pages[lane.status - 1] + 1 }} sur {{ Math.ceil(counts[lane.status] / pageSize) }}</p>
      </section>
    </div>
  </main>
</template>

<script>
const lanes = [
  { status: 1, title: 'En attente', tone: 'waiting', icon: 'mdi-timer-sand' },
  { status: 2, title: 'En préparation', tone: 'preparing', icon: 'mdi-chef-hat' },
  { status: 3, title: 'Prêtes', tone: 'ready', icon: 'mdi-check-circle-outline' },
]
const PAGE_SIZE = 10
const CALL_NOTES = [
  { delay: 0, frequency: 660, duration: 0.18 },
  { delay: 0.25, frequency: 784, duration: 0.18 },
  { delay: 0.50, frequency: 988, duration: 0.26 },
  { delay: 1.02, frequency: 660, duration: 0.18 },
  { delay: 1.27, frequency: 784, duration: 0.18 },
  { delay: 1.52, frequency: 988, duration: 0.46 },
]

export default {
  layout: 'empty',
  middleware: 'auth',
  data() {
    return { lanes, pageSize: PAGE_SIZE, orders: [], pages: [0, 0, 0], announcement: null, offline: false, audioEnabled: false, soundSupported: true }
  },
  computed: {
    counts() {
      const counts = [0, 0, 0, 0]
      for (const order of this.orders) counts[order.status]++
      return counts
    },
  },
  mounted() {
    this.running = true
    this.soundSupported = Boolean(window.AudioContext || window.webkitAudioContext)
    this.queue = []
    this.rotation = {}
    this.refresh()
    this.resume = () => {
      if (!document.hidden) return
      this.baseline = false
      this.clearAnnouncements()
    }
    document.addEventListener('visibilitychange', this.resume)
  },
  beforeDestroy() {
    this.running = false
    clearTimeout(this.pollTimer)
    Object.values(this.rotation).forEach(clearInterval)
    this.clearAnnouncements()
    document.removeEventListener('visibilitychange', this.resume)
    if (this.audio) this.audio.close().catch(() => {})
  },
  methods: {
    visible(status) {
      const start = this.pages[status - 1] * PAGE_SIZE
      const page = this.orders.filter(o => o.status === status).slice(start, start + PAGE_SIZE)
      if (status === 3 && this.announcement && !page.some(order => order.id === this.announcement.id)) {
        return [this.announcement, ...page.slice(0, PAGE_SIZE - 1)]
      }
      return page
    },
    clearAnnouncements() {
      clearTimeout(this.announcementTimer)
      this.announcement = null
      this.queue = []
      this.stopCallSound()
    },
    accept(rows) {
      const ready = rows.filter(o => o.status === 3)
      const key = o => o.id + '/' + o.entered
      const current = new Set(ready.map(key))
      const previous = new Set(this.orders.filter(o => o.status === 3).map(key))
      this.queue = this.queue.filter(o => current.has(key(o)))
      if (this.announcement && !current.has(key(this.announcement))) {
        clearTimeout(this.announcementTimer)
        this.announcement = null
        this.stopCallSound()
      }
      if (this.baseline) this.queue.push(...ready.filter(o => !previous.has(key(o))))
      this.orders = rows
      this.baseline = true
      for (const { status } of lanes) {
        const count = Math.ceil(rows.filter(o => o.status === status).length / PAGE_SIZE)
        if (this.pages[status - 1] >= count) this.$set(this.pages, status - 1, 0)
        if (count <= 1) {
          clearInterval(this.rotation[status])
          delete this.rotation[status]
        } else if (!this.rotation[status]) {
          this.rotation[status] = setInterval(() => {
            const pages = Math.ceil(this.orders.filter(o => o.status === status).length / PAGE_SIZE)
            this.$set(this.pages, status - 1, (this.pages[status - 1] + 1) % pages)
          }, 30000)
        }
      }
      this.nextAnnouncement()
    },
    nextAnnouncement() {
      if (this.announcement || !this.queue.length) return
      this.announcement = this.queue.shift()
      this.playCallSound()
      this.announcementTimer = setTimeout(() => {
        this.announcement = null
        this.nextAnnouncement()
      }, 5000)
    },
    playCallSound() {
      if (!this.audioEnabled || this.audio?.state !== 'running') return
      this.stopCallSound()
      const now = this.audio.currentTime
      const output = this.audio.createGain()
      output.connect(this.audio.destination)
      const sound = { output, notes: [] }
      this.callSound = sound
      for (const { delay, frequency, duration } of CALL_NOTES) {
        const tone = this.audio.createOscillator()
        const start = now + delay
        tone.type = 'triangle'
        tone.frequency.value = frequency
        output.gain.setValueAtTime(0.001, start)
        output.gain.exponentialRampToValueAtTime(0.22, start + 0.023)
        output.gain.exponentialRampToValueAtTime(0.001, start + duration)
        tone.connect(output)
        sound.notes.push(tone)
        tone.onended = () => {
          tone.disconnect()
          if (this.callSound === sound && tone === sound.notes[sound.notes.length - 1]) {
            this.callSound = null
            output.disconnect()
          }
        }
        tone.start(start)
        tone.stop(start + duration)
      }
    },
    stopCallSound() {
      const sound = this.callSound
      if (!sound) return
      this.callSound = null
      sound.output.disconnect()
      for (const note of sound.notes) note.stop()
    },
    async toggleSound() {
      if (this.audioEnabled) {
        this.audioEnabled = false
        this.stopCallSound()
        return
      }
      const Audio = window.AudioContext || window.webkitAudioContext
      if (!Audio) return
      try {
        this.audio = this.audio || new Audio()
        await this.audio.resume()
        this.audioEnabled = this.running && this.audio.state === 'running'
      } catch (_) { this.audioEnabled = false }
    },
    async refresh() {
      try {
        if (document.hidden) return
        const response = await this.$axios.get('/baseurl/api/v1/service-points/call-orders', {
          headers: { Authorization: 'Bearer ' + this.$store.state.users.user.token },
          timeout: 7000,
          skipGlobalErrorNotification: true,
        })
        if (!this.running || document.hidden) return
        this.offline = false
        this.accept(response.data.data)
      } catch (error) {
        if (!this.running) return
        this.baseline = false
        this.clearAnnouncements()
        this.offline = true
        if ([401, 403].includes(error.response?.status)) {
          this.running = false
          this.orders = []
          await this.$store.dispatch('clearAuthentication')
          await this.$store.dispatch('users/clearAuthenticatedUser')
          require('../helpers/sessionAuth').clearStoredAuth(localStorage, { preserveTableAccessToken: false })
          this.$router.replace('/login')
        }
      } finally {
        if (this.running) this.pollTimer = setTimeout(this.refresh, 2000)
      }
    },
  },
}
</script>

<style scoped>
.board {
  --board-gap: clamp(10px, 1.4vw, 28px);
  --lane-padding: clamp(10px, 1.2vw, 24px);
  --call-blue: var(--se-color-primary-hover);
  display: flex;
  flex-direction: column;
  gap: var(--board-gap);
  min-height: 100vh;
  min-height: 100svh;
  padding: clamp(12px, 1.9vw, 36px);
  background: var(--se-color-bg);
  color: var(--se-color-text);
  font-family: var(--se-font-family);
}
.board-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: var(--board-gap);
  min-height: clamp(88px, 14vh, 154px);
  padding: var(--se-space-3) clamp(14px, 2vw, 38px);
  border: 1px solid var(--se-color-border);
  border-radius: var(--se-radius-lg);
  background: var(--se-color-surface);
}
.board-header--calling {
  border-color: var(--call-blue);
  background: var(--call-blue);
  color: var(--se-color-surface);
}
.board-message { min-width: 0; }
.board-title, .board-call {
  display: flex;
  align-items: center;
  gap: clamp(10px, 1.4vw, 24px);
}
.board-title > .v-icon, .board-call > .v-icon {
  display: grid;
  place-items: center;
  flex: 0 0 clamp(40px, 4vw, 76px);
  aspect-ratio: 1;
  border-radius: var(--se-radius-lg);
  background: var(--se-color-primary-soft);
  color: var(--call-blue);
  font-size: clamp(20px, 2.2vw, 38px);
}
.board-call > .v-icon { background: var(--se-color-surface); }
.board-title h1 {
  color: var(--se-color-text);
  font-size: clamp(20px, 2.6vw, 52px);
  font-weight: var(--se-weight-semibold);
  line-height: 1.15;
}
.board-call h1 {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--se-space-1) var(--board-gap);
  color: inherit;
  font-size: clamp(15px, 2.2vw, 44px);
  font-weight: var(--se-weight-semibold);
  line-height: 1.15;
}
.board-call strong {
  font-size: clamp(32px, 5vw, 96px);
  font-variant-numeric: tabular-nums;
  letter-spacing: -0.024em;
  overflow-wrap: anywhere;
}
.board-call { animation: call-enter 250ms cubic-bezier(0.16, 1, 0.3, 1); }
@keyframes call-enter {
  from { opacity: 0.76; transform: translateX(12px); }
  to { opacity: 1; transform: translateX(0); }
}
.board-sound {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: var(--se-space-2);
  flex: 0 0 auto;
  min-height: var(--se-touch-target);
  padding: 0 var(--se-space-3);
  border: 1px solid var(--se-color-border);
  border-radius: var(--se-radius-md);
  background: var(--se-color-surface);
  color: var(--call-blue);
  font-size: var(--se-font-small);
  font-weight: var(--se-weight-semibold);
  text-align: center;
}
.board-sound .v-icon { color: inherit; }
.board-sound:not(:disabled):hover { background: var(--se-color-primary-soft); }
.board-sound:focus-visible { outline: 2px solid currentColor; outline-offset: -4px; }
.board-sound:disabled { color: var(--se-color-text-muted); }
.board .notice {
  align-self: flex-start;
  margin: 0;
  padding: var(--se-space-2) var(--se-space-3);
  border-radius: var(--se-radius-md);
  background: var(--se-color-warning-soft);
  color: var(--se-color-warning-ink);
}
.lanes {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  flex: 1;
  gap: var(--board-gap);
}
.lane {
  display: flex;
  flex-direction: column;
  min-width: 0;
  padding: var(--lane-padding);
  border: 1px solid var(--se-color-border);
  border-radius: var(--se-radius-lg);
  background: var(--se-color-surface);
}
.lane--waiting { --lane-tile: var(--se-color-warning-soft); --lane-ink: var(--se-color-warning-ink); }
.lane--preparing { --lane-tile: var(--se-color-success-soft); --lane-ink: var(--se-color-success-ink); }
.lane--ready { --lane-tile: var(--se-color-primary-soft); --lane-ink: var(--call-blue); }
.lane-header {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  align-items: center;
  gap: clamp(6px, 0.9vw, 18px);
  margin-bottom: var(--lane-padding);
  color: var(--lane-ink);
}
.lane-header h2 {
  font-size: clamp(16px, 2.1vw, 42px);
  font-weight: var(--se-weight-semibold);
  line-height: 1.15;
}
.lane-header > .v-icon, .lane-count {
  display: grid;
  place-items: center;
  min-height: clamp(28px, 3vw, 56px);
  min-width: clamp(28px, 3vw, 56px);
  border-radius: var(--se-radius-md);
  background: var(--lane-tile);
  color: inherit;
}
.lane-header > .v-icon { font-size: clamp(17px, 1.6vw, 30px); }
.lane-count {
  padding-inline: var(--se-space-2);
  font-size: clamp(14px, 1.35vw, 26px);
  font-weight: var(--se-weight-semibold);
  font-variant-numeric: tabular-nums;
}
.board .lane-orders {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: clamp(6px, 0.75vw, 14px);
  margin: 0;
  padding: 0;
  list-style: none;
}
.lane-orders li {
  display: grid;
  place-items: center;
  min-height: clamp(42px, 10.8vh, 15rem);
  padding: var(--se-space-1) var(--se-space-2);
  border-radius: var(--se-radius-md);
  background: var(--lane-tile);
  color: var(--lane-ink);
  font-size: clamp(17px, 3.3vw, 88px);
  font-weight: var(--se-weight-bold);
  font-variant-numeric: tabular-nums;
  line-height: 1;
  overflow-wrap: anywhere;
  text-align: center;
}
.lane-orders .lane-order--called {
  background: var(--call-blue);
  color: var(--se-color-surface);
}
.board .lane-empty, .board .lane-pagination {
  margin: 0;
  color: var(--se-color-text-muted);
  font-size: clamp(13px, 1.1vw, 20px);
  text-align: center;
}
.board .lane-empty { margin-block: auto; padding-block: var(--se-space-6); }
.board .lane-pagination { margin-top: auto; padding-top: var(--se-space-3); font-variant-numeric: tabular-nums; }
@media (max-width: 760px) {
  .lane-header { grid-template-columns: minmax(0, 1fr) auto; }
  .lane-header > .v-icon { display: none; }
  .board .lane-orders { grid-template-columns: minmax(0, 1fr); }
  .board-sound { flex-shrink: 1; }
}
@media (prefers-reduced-motion: reduce) {
  .board-call { animation: none; }
}
</style>
