<template>
  <section class="wallet-editor" aria-label="Personnalisation de la carte Wallet">
    <div class="wallet-workspace">
      <v-form ref="styleForm" class="wallet-style se-panel" @submit.prevent="saveStyle('colors')">
        <h2>Couleurs de la carte</h2>

        <div class="wallet-colors">
          <div v-for="field in colorFields" :key="field.key" class="wallet-color-field">
            <input
              type="color"
              :value="previewColors[field.key]"
              :aria-label="'Choisir la ' + field.label.toLowerCase()"
              :disabled="working"
              @input="$data[field.key] = $event.target.value"
            >
            <v-text-field
              v-model="$data[field.key]"
              :label="field.label"
              :rules="[color]"
              :disabled="working"
              autocomplete="off"
              spellcheck="false"
              outlined
              dense
              hide-details="auto"
            />
          </div>
        </div>

        <v-alert v-if="lowContrast" type="warning" text dense class="wallet-contrast">
          Le texte est difficile à lire avec ces couleurs.
        </v-alert>

        <div class="wallet-style-actions">
          <v-btn
            type="submit"
            color="primary"
            class="text-none wallet-action"
            :loading="savingStyle === 'colors'"
            :disabled="working || !styleChanged"
          >Enregistrer les couleurs</v-btn>
          <span v-if="styleMessage" class="wallet-feedback" role="status">{{ styleMessage }}</span>
          <span v-else-if="styleChanged" class="wallet-hint">Modifications non enregistrées</span>
        </div>
      </v-form>

      <section class="wallet-preview-stage se-panel" aria-labelledby="wallet-preview-title">
        <div class="wallet-preview-heading">
          <h2 id="wallet-preview-title">Aperçu Apple Wallet</h2>
          <span class="wallet-preview-label">Carte de démonstration</span>
        </div>
        <figure class="wallet-preview-figure">
          <div
            class="wallet-card-preview"
            role="group"
            aria-label="Aperçu illustratif de la carte Apple Wallet"
            :style="{ backgroundColor: previewColors.backgroundColor, color: previewColors.foregroundColor }"
          >
            <div class="wallet-card-header">
              <div class="wallet-card-identity">
                <img v-if="visibleArtwork.logo" :src="visibleArtwork.logo" alt="" class="wallet-card-logo">
                <strong>{{ program.name }}</strong>
              </div>
              <div class="wallet-card-points">
                <span>Points</span>
                <strong>{{ cardPreview.balance }}</strong>
              </div>
            </div>

            <div v-if="visibleArtwork.strip || cardPreview.progress" :class="{ 'wallet-card-banner': visibleArtwork.strip }">
              <img v-if="visibleArtwork.strip" :src="visibleArtwork.strip" alt="Bannière de la carte" class="wallet-card-strip">
              <div
                v-if="cardPreview.progress"
                class="wallet-card-progress"
                role="progressbar"
                :aria-label="`Progression vers ${cardPreview.progress.rewardName}`"
                :aria-valuemin="0"
                :aria-valuenow="cardPreview.progress.value"
                :aria-valuemax="cardPreview.progress.max"
              >
                <div class="wallet-card-progress-track">
                  <div class="wallet-card-progress-fill" :style="{ width: `${cardPreview.progress.ratio * 100}%` }" />
                </div>
              </div>
            </div>

            <div class="wallet-card-footer">
              <div>
                <span class="wallet-card-field-label">Récompense</span>
                <p>{{ cardPreview.rewardText }}</p>
              </div>
              <span class="wallet-card-number">0000 0000 0000 0000</span>
            </div>
          </div>
          <figcaption class="wallet-hint">
            {{ cardPreview.progress
              ? 'Exemple de solde et de progression. Chaque client voit ses propres points.'
              : 'Ajoutez une récompense active dans Fidélité pour afficher la progression.' }}
          </figcaption>
        </figure>
      </section>
      <section class="wallet-assets se-panel" aria-labelledby="wallet-assets-title">
        <header class="wallet-assets-heading">
          <h2 id="wallet-assets-title">Visuels Wallet</h2>
          <p class="wallet-hint">Importez et recadrez vos images, puis publiez les visuels prêts.</p>
        </header>

        <section v-for="group in assetGroups" :key="group.key" class="wallet-platform">
          <h3>{{ group.label }}</h3>
          <v-alert v-if="group.key === 'apple' && program.appleWalletAvailable === false" type="info" text dense class="wallet-platform-alert">
            Apple Wallet reste à configurer. Vous pouvez déjà préparer les visuels.
          </v-alert>
          <div v-for="asset in group.assets" :key="asset.kind" class="wallet-artwork">
            <div class="wallet-artwork-heading">
              <div class="wallet-artwork-icon" aria-hidden="true">
                <img v-if="visibleArtwork[asset.kind]" :src="visibleArtwork[asset.kind]" referrerpolicy="no-referrer" alt="">
                <v-icon v-else color="primary">{{ asset.icon }}</v-icon>
              </div>
              <div>
                <h4>{{ asset.label }}</h4>
                <p class="wallet-hint">{{ asset.format }}</p>
                <p v-if="$data[asset.kind]" class="wallet-feedback" role="status">Prêt à publier</p>
              </div>
            </div>
            <ImageCropper
              :key="`${asset.kind}-${assetFormVersion}`"
              class="wallet-artwork-control"
              :value="$data[asset.kind]"
              :ratio="asset.ratio"
              :disabled="working"
              output-mime-type="image/png"
              compact
              @input="setArtwork(asset.kind, $event)"
            >
              <template #empty="{ pick }">
                <v-btn
                  outlined
                  color="primary"
                  class="text-none wallet-action"
                  :disabled="working"
                  :aria-label="`${visibleArtwork[asset.kind] ? 'Remplacer' : 'Importer'} · ${asset.description}`"
                  @click="pick"
                >
                  <v-icon left small>mdi-upload-outline</v-icon>
                  {{ visibleArtwork[asset.kind] ? 'Remplacer' : 'Importer' }}
                </v-btn>
              </template>
            </ImageCropper>
          </div>
          <details v-if="group.key === 'google'" class="wallet-logo-link">
            <summary>Utiliser un lien HTTPS</summary>
            <v-form ref="logoForm" @submit.prevent="saveStyle('logo')">
              <v-text-field
                v-model="logoUrl"
                outlined
                dense
                hide-details="auto"
                label="URL HTTPS du logo"
                type="url"
                :disabled="working"
              />
              <div class="wallet-style-actions">
                <v-btn
                  type="submit"
                  color="primary"
                  outlined
                  class="text-none wallet-action"
                  :loading="savingStyle === 'logo'"
                  :disabled="working || !logoLinkChanged"
                >Enregistrer le lien</v-btn>
                <span v-if="logoLinkMessage" class="wallet-feedback" role="status">{{ logoLinkMessage }}</span>
              </div>
            </v-form>
          </details>
        </section>

        <footer class="wallet-assets-actions">
          <v-btn
            color="primary"
            class="text-none wallet-action"
            :disabled="working || !pendingArtwork"
            :loading="publishing"
            @click="publish"
          >Publier les visuels</v-btn>
          <span v-if="message" class="wallet-feedback" role="status">{{ message }}</span>
        </footer>

        <v-alert v-if="error || loyalty.assetsError" type="error" text dense role="alert" class="wallet-assets-error">
          {{ error || loyalty.assetsError }}
        </v-alert>
      </section>
    </div>
  </section>
</template>

<script>
import ImageCropper from '@/components/ImageCropper.vue'
const { buildWalletImageVariants } = require('@/helpers/loyaltyWalletImages')
const { buildWalletCardPreview } = require('@/helpers/loyaltyWalletPreview')

const colorFields = [
  { key: 'backgroundColor', label: 'Couleur de fond', fallback: '#173A32' },
  { key: 'foregroundColor', label: 'Couleur du texte', fallback: '#FFFFFF' },
]
const appleAssets = [
  { kind: 'icon', label: 'Icône de notification', description: 'Icône des notifications Apple Wallet', format: 'Image carrée', icon: 'mdi-bell-outline', ratio: 1 },
  { kind: 'logo', label: 'Logo de la carte', description: 'Logo Apple Wallet', format: 'Logo horizontal', icon: 'mdi-image-outline', ratio: 160 / 50 },
  { kind: 'strip', label: 'Bannière', description: 'Bannière Apple Wallet', format: 'Image panoramique', icon: 'mdi-image-wide-outline', ratio: 375 / 144 },
]
const assetGroups = [
  { key: 'apple', label: 'Apple Wallet', assets: appleAssets },
  { key: 'google', label: 'Google Wallet', assets: [
    { kind: 'googleLogo', label: 'Logo du programme', description: 'Logo Google Wallet', format: 'Image carrée · 660 × 660 px', icon: 'mdi-image-outline', ratio: 1 },
  ] },
]
const assets = assetGroups.flatMap(group => group.assets)
const isHexColor = value => /^#[a-f0-9]{6}$/i.test(value)

function luminance(hex) {
  const channels = hex.slice(1).match(/../g).map(pair => {
    const value = parseInt(pair, 16) / 255
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
  })
  return channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722
}

export default {
  components: { ImageCropper },
  props: { program: { type: Object, required: true } },
  data() {
    return {
      assetGroups,
      colorFields,
      icon: null,
      logo: null,
      strip: null,
      googleLogo: null,
      iconPreview: '',
      logoPreview: '',
      stripPreview: '',
      draftPreviews: { icon: '', logo: '', strip: '', googleLogo: '' },
      backgroundColor: this.program.backgroundColor || colorFields[0].fallback,
      foregroundColor: this.program.foregroundColor || colorFields[1].fallback,
      logoUrl: this.program.logoUrl || '',
      assetFormVersion: 0,
      savingStyle: null,
      publishing: false,
      styleMessage: '',
      logoLinkMessage: '',
      message: '',
      error: '',
      sequence: 0,
    }
  },
  computed: {
    loyalty() { return this.$store.state.loyalty },
    working() { return this.savingStyle || this.publishing || this.loyalty.busy || this.loyalty.assetsBusy },
    cardPreview() { return buildWalletCardPreview(this.program) },
    styleChanged() {
      return colorFields.some(({ key, fallback }) => (
        this[key].toUpperCase() !== (this.program[key] || fallback).toUpperCase()
      ))
    },
    logoLinkChanged() { return this.logoUrl !== (this.program.logoUrl || '') },
    previewColors() {
      return Object.fromEntries(colorFields.map(({ key, fallback }) => {
        const saved = this.program[key]
        return [key, isHexColor(this[key]) ? this[key] : isHexColor(saved) ? saved : fallback]
      }))
    },
    lowContrast() {
      const colors = Object.values(this.previewColors).map(luminance)
      return (Math.max(...colors) + 0.05) / (Math.min(...colors) + 0.05) < 4.5
    },
    visibleArtwork() {
      return {
        ...Object.fromEntries(appleAssets.map(({ kind }) => [kind, this.draftPreviews[kind] || this[`${kind}Preview`]])),
        googleLogo: this.draftPreviews.googleLogo || this.program.logoUrl || '',
      }
    },
    pendingArtwork() { return assets.some(({ kind }) => this[kind]) },
  },
  watch: {
    'program.walletAssetVersion': { immediate: true, handler() { this.loadPreviews() } },
    styleChanged(changed) { if (changed) this.styleMessage = '' },
    logoLinkChanged(changed) { if (changed) this.logoLinkMessage = '' },
  },
  beforeDestroy() {
    this.sequence++
    this.releasePreviews()
    for (const { kind } of assets) {
      if (this.draftPreviews[kind]) URL.revokeObjectURL(this.draftPreviews[kind])
    }
  },
  methods: {
    color(value) { return isHexColor(value) || 'Utilisez le format #RRGGBB' },
    setArtwork(kind, blob) {
      if (this.draftPreviews[kind]) URL.revokeObjectURL(this.draftPreviews[kind])
      this[kind] = blob
      this.draftPreviews[kind] = blob ? URL.createObjectURL(blob) : ''
      this.message = ''
      this.error = ''
    },
    releasePreviews() {
      for (const { kind } of appleAssets) {
        const key = `${kind}Preview`
        if (this[key]) URL.revokeObjectURL(this[key])
        this[key] = ''
      }
    },
    async loadPreviews() {
      const sequence = ++this.sequence
      this.releasePreviews()
      if (!this.program.walletAssetVersion) return

      await Promise.all(appleAssets.map(async ({ kind }) => {
        const blob = await this.$store.dispatch('loyalty/loadWalletAssetPreview', `/baseurl/api/v1/loyalty/wallet/assets/${this.program.walletAssetVersion}/${kind}.png`)
        if (blob && sequence === this.sequence && !this._isDestroyed) {
          this[`${kind}Preview`] = URL.createObjectURL(blob)
        }
      }))
    },
    async saveStyle(section) {
      const savingLogo = section === 'logo'
      const form = savingLogo ? this.$refs.logoForm?.[0] : this.$refs.styleForm
      const changed = savingLogo ? this.logoLinkChanged : this.styleChanged
      if (this.working || !changed || !form?.validate()) return

      const messageKey = savingLogo ? 'logoLinkMessage' : 'styleMessage'
      const changes = savingLogo
        ? { logoUrl: this.logoUrl }
        : { backgroundColor: this.backgroundColor, foregroundColor: this.foregroundColor }
      this.savingStyle = section
      this[messageKey] = ''
      try {
        const result = await this.$store.dispatch('loyalty/saveProgram', {
          ...this.program,
          ...changes,
        })
        if (result && !this._isDestroyed) {
          if (savingLogo) {
            this.logoUrl = result.logoUrl || ''
          } else {
            this.backgroundColor = result.backgroundColor || this.backgroundColor
            this.foregroundColor = result.foregroundColor || this.foregroundColor
          }
          this.$emit('saved', result)
          this[messageKey] = savingLogo ? 'Lien enregistré.' : 'Couleurs enregistrées.'
        }
      } finally {
        this.savingStyle = null
      }
    },
    async publish() {
      if (this.working || !assets.some(({ kind }) => this[kind])) return

      this.publishing = true
      this.message = ''
      this.error = ''
      try {
        const body = new FormData()
        for (const { kind } of assets) {
          if (!this[kind]) continue
          for (const file of await buildWalletImageVariants(this[kind], { kind })) {
            body.append(file.name, file.blob, `${file.name}.png`)
          }
        }
        if (this._isDestroyed) return

        const result = await this.$store.dispatch('loyalty/uploadWalletAssets', body)
        if (result && !this._isDestroyed) {
          for (const { kind } of assets) this.setArtwork(kind, null)
          this.assetFormVersion++
          if (result.googleLogoUrl) {
            this.logoUrl = result.googleLogoUrl
            this.logoLinkMessage = ''
          }
          this.$emit('saved', {
            ...this.program,
            walletAssetVersion: result.assetVersion,
            ...(result.googleLogoUrl ? { logoUrl: result.googleLogoUrl } : {}),
          })
          this.message = 'Visuel publié. La mise à jour des cartes est en attente.'
        }
      } catch (error) {
        this.error = error.message
      } finally {
        this.publishing = false
      }
    },
  },
}
</script>

<style scoped>
.wallet-editor {
  container-type: inline-size;
}

.wallet-editor h2,
.wallet-editor h3,
.wallet-editor h4 {
  color: var(--se-color-text);
  font-weight: var(--se-weight-semibold);
  line-height: 1.35;
}

.wallet-editor h2 {
  font-size: var(--se-font-title);
  letter-spacing: -.025em;
}

.wallet-editor h3 {
  font-size: var(--se-font-body);
}

.wallet-editor h4 {
  font-size: var(--se-font-small);
}

.wallet-workspace {
  display: grid;
  grid-template-columns: minmax(0, 7fr) minmax(0, 5fr);
  grid-template-areas:
    'style preview'
    'assets preview';
  align-items: start;
  gap: var(--se-space-5);
  max-width: 1320px;
}

.wallet-style,
.wallet-preview-stage,
.wallet-assets {
  min-width: 0;
  padding: clamp(var(--se-space-4), 2cqi, var(--se-space-6));
  border-radius: var(--se-radius-lg);
}

.wallet-style {
  grid-area: style;
}

.wallet-hint {
  margin: 0;
  color: var(--se-color-text-muted);
  font-size: var(--se-font-small);
  line-height: 1.5;
}

.wallet-assets-heading > .wallet-hint {
  margin: var(--se-space-1) 0 0;
}

.wallet-colors {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 13rem), 1fr));
  gap: var(--se-space-3);
  margin: var(--se-space-4) 0 0;
}

.wallet-color-field {
  display: grid;
  grid-template-columns: 44px minmax(0, 1fr);
  align-items: start;
  gap: 8px;
}

.wallet-color-field input[type='color'] {
  width: 44px;
  height: 40px;
  padding: 4px;
  border: 1px solid var(--se-color-border);
  border-radius: var(--se-radius-sm);
  background: var(--se-color-surface);
  cursor: pointer;
}

.wallet-color-field input[type='color']:focus-visible {
  outline: 2px solid var(--se-color-primary);
  outline-offset: 2px;
}

.wallet-color-field input[type='color']:disabled {
  cursor: default;
  opacity: .55;
}

.wallet-contrast {
  margin: var(--se-space-4) 0 0;
}

.wallet-style-actions,
.wallet-assets-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 14px;
}

.wallet-style-actions {
  margin-top: var(--se-space-4);
}

.wallet-logo-link {
  margin-top: var(--se-space-2);
  color: var(--se-color-text-muted);
  font-size: var(--se-font-small);
}

.wallet-logo-link summary {
  min-height: var(--se-touch-target);
  width: fit-content;
  padding-block: var(--se-space-3);
  color: var(--se-color-primary-hover);
  cursor: pointer;
}

.wallet-logo-link ::v-deep .v-input__slot {
  box-sizing: border-box;
}

.wallet-editor .wallet-action {
  min-height: var(--se-touch-target);
  letter-spacing: normal;
}

.wallet-editor .wallet-feedback {
  margin: 0;
  color: var(--se-color-success-ink);
  font-size: var(--se-font-small);
  line-height: 1.5;
}

.wallet-preview-stage {
  grid-area: preview;
  position: sticky;
  top: 80px;
  background: var(--se-color-surface-muted);
}

.wallet-preview-heading {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 4px 12px;
}

.wallet-preview-label {
  color: var(--se-color-text-muted);
  font-size: var(--se-font-caption);
}

.wallet-preview-figure {
  max-width: 410px;
  margin: 16px auto 0;
}

.wallet-preview-figure figcaption {
  margin-top: 12px;
}

.wallet-card-preview {
  --wallet-card-padding: clamp(14px, 3cqi, 22px);
  padding: var(--wallet-card-padding);
  border-radius: var(--se-radius-lg);
  box-shadow: var(--se-shadow-floating);
  transition: background-color 160ms ease-out, color 160ms ease-out;
}

.wallet-card-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  margin-bottom: 14px;
}

.wallet-card-identity {
  display: grid;
  align-content: start;
  gap: 6px;
  min-width: 0;
  overflow-wrap: anywhere;
}

.wallet-card-logo {
  display: block;
  width: auto;
  max-width: 112px;
  max-height: 34px;
  object-fit: contain;
  object-position: left;
}

.wallet-card-points {
  display: grid;
  justify-items: end;
  flex: none;
  font-size: var(--se-font-caption);
  font-variant-numeric: tabular-nums;
}

.wallet-card-points strong {
  font-size: var(--se-font-display);
  line-height: 1.15;
}

.wallet-card-banner {
  position: relative;
  margin: 0 calc(-1 * var(--wallet-card-padding));
}

.wallet-card-strip {
  display: block;
  width: 100%;
  aspect-ratio: 375 / 144;
  object-fit: cover;
}

.wallet-card-banner .wallet-card-progress {
  position: absolute;
  inset: auto 0 0;
  padding: 9px var(--wallet-card-padding);
  background: color-mix(in srgb, var(--se-color-text) 78%, transparent);
  color: var(--se-color-surface);
}

.wallet-card-progress-track {
  height: 5px;
  overflow: hidden;
  border-radius: var(--se-radius-pill);
  background: color-mix(in srgb, currentColor 28%, transparent);
}

.wallet-card-progress-fill {
  height: 100%;
  border-radius: inherit;
  background: currentColor;
}

.wallet-card-footer {
  display: grid;
  gap: 16px;
  padding-top: 14px;
}

.wallet-card-footer p {
  margin: 3px 0 0;
  font-size: var(--se-font-small);
  overflow-wrap: anywhere;
}

.wallet-card-field-label,
.wallet-card-number {
  font-size: var(--se-font-caption);
}

.wallet-card-number {
  justify-self: center;
  font-variant-numeric: tabular-nums;
  letter-spacing: .06em;
}

.wallet-assets {
  grid-area: assets;
}

.wallet-platform {
  margin-top: var(--se-space-5);
  border-top: 1px solid var(--se-color-border-soft);
  padding-top: var(--se-space-4);
}

.wallet-platform-alert {
  margin: var(--se-space-2) 0 0;
}

.wallet-artwork {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  min-width: 0;
  gap: var(--se-space-2) var(--se-space-3);
  padding-block: var(--se-space-2);
}

.wallet-platform > h3 + .wallet-artwork {
  margin-top: var(--se-space-2);
}

.wallet-artwork + .wallet-artwork {
  border-top: 1px solid var(--se-color-border-soft);
}

.wallet-artwork-heading {
  display: flex;
  flex: 1 1 170px;
  align-items: center;
  min-width: 0;
  gap: var(--se-space-3);
}

.wallet-artwork-heading .wallet-hint {
  font-size: var(--se-font-meta);
  overflow-wrap: anywhere;
}

.wallet-artwork-control:has(.stage) {
  flex-basis: 100%;
  min-width: 0;
}

.wallet-artwork-icon {
  display: grid;
  place-items: center;
  flex: 0 0 42px;
  width: 42px;
  height: 42px;
  overflow: hidden;
  border-radius: var(--se-radius-md);
  background: var(--se-color-primary-soft);
}

.wallet-artwork-icon img {
  width: 100%;
  height: 100%;
  object-fit: contain;
}

.wallet-artwork .wallet-feedback {
  font-size: var(--se-font-meta);
}

.wallet-assets-actions {
  border-top: 1px solid var(--se-color-border-soft);
  margin-top: var(--se-space-2);
  padding-top: var(--se-space-4);
}

.wallet-assets-error {
  margin: 12px 0 0;
}

@container (max-width: 820px) {
  .wallet-workspace {
    grid-template-columns: minmax(0, 1fr);
    grid-template-areas: 'style' 'preview' 'assets';
  }

  .wallet-preview-stage {
    position: static;
  }
}

@media (prefers-reduced-motion: reduce) {
  .wallet-card-preview {
    transition: none;
  }
}
</style>
