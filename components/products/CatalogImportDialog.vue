<template>
  <v-dialog
    :value="value"
    :fullscreen="$vuetify.breakpoint.xsOnly"
    attach
    persistent
    scrollable
    max-width="940"
    aria-labelledby="catalog-import-title"
  >
    <v-card>
      <v-card-title class="se-modal-title">
        <h2 id="catalog-import-title" class="text-h6">Importer un catalogue</h2>
      </v-card-title>

      <v-card-text class="catalog-import-content">
        <v-alert v-if="error" dense outlined type="error" role="alert">
          {{ error }}
        </v-alert>

        <template v-if="!preview">
          <p>
            Choisissez un catalogue JSON ou un ZIP contenant le JSON et les
            photos des catégories, des produits et des choix.
          </p>
          <v-file-input
            v-model="sourceFile"
            accept=".json,.zip"
            outlined
            prepend-icon="mdi-file-upload-outline"
            label="Fichier catalogue"
            show-size
            :disabled="Boolean(busy)"
          />
        </template>

        <template v-else>
          <p class="catalog-import-file font-weight-medium">
            {{ sourceFile.name }}
          </p>

          <section
            v-if="preview.issues.length || resolvedMatches.length"
            class="mb-5"
          >
            <h3 class="text-subtitle-1 font-weight-bold mb-2">
              Correspondances
            </h3>

            <div v-for="issue in preview.issues" :key="issue.key" class="mb-3">
              <v-select
                v-if="issue.candidates && issue.candidates.length"
                :value="resolutions[issue.key]"
                :items="issue.candidates"
                item-text="label"
                item-value="id"
                :label="issue.message"
                placeholder="Choisir la fiche"
                clearable
                dense
                outlined
                hide-details
                :disabled="Boolean(busy)"
                @change="resolveIssue(issue, $event)"
              />
              <v-alert v-else dense outlined type="warning" class="mb-0">
                {{ issue.message }}
              </v-alert>
            </div>

            <v-select
              v-for="issue in resolvedMatches"
              :key="issue.key"
              :value="resolutions[issue.key]"
              :items="issue.candidates"
              item-text="label"
              item-value="id"
              :label="issue.message"
              clearable
              dense
              outlined
              hide-details
              class="mb-3"
              :disabled="Boolean(busy)"
              @change="resolveIssue(issue, $event)"
            />
          </section>

          <v-tabs v-model="tab" class="catalog-import-tabs" show-arrows>
            <v-tab class="text-none">Modifications</v-tab>
            <v-tab class="text-none">Photos</v-tab>
          </v-tabs>
          <v-tabs-items v-model="tab" class="catalog-import-tab-content">
            <v-tab-item>
              <v-alert v-if="moveCount" dense text type="info" role="status">
                {{ moveCount }}
                {{
                  moveCount === 1
                    ? 'produit changera de catégorie.'
                    : 'produits changeront de catégorie.'
                }}
                Les catégories vides seront conservées.
              </v-alert>
              <v-simple-table
                v-if="preview.changes.length"
                dense
                class="catalog-import-table"
              >
                <template #default>
                  <thead>
                    <tr>
                      <th scope="col">Élément</th>
                      <th scope="col">Action</th>
                      <th scope="col" class="text-right">Avant</th>
                      <th scope="col" class="text-right">Après</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr
                      v-for="(change, index) in preview.changes"
                      :key="`${change.key}:${index}`"
                    >
                      <td>{{ change.label }}</td>
                      <td>{{ actionLabel(change.action) }}</td>
                      <td class="text-right catalog-import-amount">
                        {{ displayChange(change.before) }}
                      </td>
                      <td class="text-right catalog-import-amount">
                        {{ displayChange(change.after) }}
                      </td>
                    </tr>
                  </tbody>
                </template>
              </v-simple-table>
              <p v-else class="mb-0">
                Aucune fiche à ajouter ou à modifier. Vérifiez les images dans
                l’onglet Photos avant de confirmer.
              </p>

              <section
                v-if="preview.notes && preview.notes.length"
                class="mt-4"
              >
                <h3 class="text-subtitle-1 font-weight-bold mb-1">
                  Notes du fichier
                </h3>
                <ul>
                  <li v-for="(note, index) in preview.notes" :key="index">
                    <strong v-if="note.section">{{ note.section }}.</strong>
                    {{ note.note }}
                  </li>
                </ul>
              </section>
            </v-tab-item>
            <v-tab-item>
              <CatalogImportPhotos
                :targets="preview.imageTargets"
                :assets="assets"
                :images="images"
                :load-photo="loadPhoto"
                :disabled="Boolean(busy)"
                :uploading="busy === 'photos'"
                @upload="uploadPhotos"
                @select-image="selectImage"
              />
            </v-tab-item>
          </v-tabs-items>
        </template>
      </v-card-text>

      <v-divider />
      <v-card-actions class="catalog-import-actions">
        <v-spacer />
        <v-btn text class="text-none" :disabled="Boolean(busy)" @click="close">
          Annuler
        </v-btn>
        <v-btn
          v-if="preview"
          color="primary"
          class="text-none"
          :disabled="!canApply"
          :loading="busy === 'apply'"
          @click="applyImport"
        >
          Confirmer l’import
        </v-btn>
        <v-btn
          v-else
          color="primary"
          class="text-none"
          :disabled="!sourceFile || Boolean(busy)"
          :loading="busy === 'prepare'"
          @click="prepareImport"
        >
          Préparer l’aperçu
        </v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>

<script>
import CatalogImportPhotos from '@/components/products/CatalogImportPhotos'
import {
  createCatalogImportApi,
  reconcileImageOverrides,
  syncImageSelections,
} from '@/helpers/catalogImport'
import { formatPrice } from '@/helpers/price-functions'

const initialState = () => ({
  sourceFile: null,
  preview: null,
  draftId: null,
  resolutions: {},
  matchOptions: {},
  assets: [],
  imageOverrides: {},
  busy: '',
  error: '',
  tab: 0,
})

const importError = (error, fallback) =>
  error.response?.data?.message || fallback
const PHOTO_UPLOAD_BATCH_SIZE = 10

export default {
  name: 'CatalogImportDialog',
  components: { CatalogImportPhotos },
  props: {
    value: { type: Boolean, default: false },
  },
  data: initialState,
  computed: {
    moveCount() {
      return this.preview
        ? this.preview.changes.filter((change) => change.action === 'move')
            .length
        : 0
    },
    images() {
      return syncImageSelections(
        this.preview?.imageTargets || [],
        this.assets,
        this.imageOverrides
      )
    },
    canApply() {
      return Boolean(this.preview && !this.preview.issues.length && !this.busy)
    },
    resolvedMatches() {
      const currentIssues = new Set(
        this.preview?.issues.map((issue) => issue.key)
      )
      return Object.values(this.matchOptions).filter(
        (issue) =>
          !currentIssues.has(issue.key) && this.resolutions[issue.key] != null
      )
    },
  },
  beforeDestroy() {
    if (this.draftId && this.busy !== 'apply') {
      this.api()
        .discard(this.draftId)
        .catch(() => {})
    }
  },
  methods: {
    api() {
      return createCatalogImportApi(this.$axios, localStorage.getItem('token'))
    },
    acceptPreview({ draftId, assets, preview }, resetReplacements = false) {
      this.imageOverrides = reconcileImageOverrides(
        this.preview?.imageTargets || [],
        preview.imageTargets,
        this.imageOverrides,
        resetReplacements
      )
      this.draftId = draftId
      this.preview = preview
      this.assets = assets
      for (const issue of preview.issues) {
        if (issue.candidates?.length)
          this.$set(this.matchOptions, issue.key, issue)
      }
    },
    async prepareImport() {
      if (!this.sourceFile || this.busy) return
      this.busy = 'prepare'
      this.error = ''
      try {
        this.acceptPreview(await this.api().start(this.sourceFile))
      } catch (error) {
        this.error = importError(error, 'Impossible de préparer cet import.')
      } finally {
        this.busy = ''
      }
    },
    async resolveIssue(issue, id) {
      if (this.busy) return
      this.busy = 'preview'
      this.error = ''
      const resolutions = { ...this.resolutions }
      if (id == null) delete resolutions[issue.key]
      else resolutions[issue.key] = id
      try {
        const result = await this.api().preview(this.draftId, {
          resolutions,
        })
        this.resolutions = resolutions
        this.acceptPreview(result)
      } catch (error) {
        this.error = importError(
          error,
          'Impossible d’actualiser les correspondances.'
        )
      } finally {
        this.busy = ''
      }
    },
    async uploadPhotos(files, targetKey) {
      if (!this.draftId || !files.length || this.busy) return
      this.busy = 'photos'
      this.error = ''
      const previousAssets = new Set(this.assets.map((asset) => asset.id))
      try {
        const api = this.api()
        for (
          let offset = 0;
          offset < files.length;
          offset += PHOTO_UPLOAD_BATCH_SIZE
        ) {
          const batch = files.slice(offset, offset + PHOTO_UPLOAD_BATCH_SIZE)
          this.acceptPreview(
            await api.addImages(this.draftId, batch, this.resolutions)
          )
        }
        if (targetKey) {
          const uploaded = this.assets.find(
            (asset) => !previousAssets.has(asset.id)
          )
          if (uploaded)
            this.selectImage(targetKey, {
              assetId: uploaded.id,
              replace: false,
            })
        }
      } catch (error) {
        this.error = importError(error, 'Impossible d’ajouter ces photos.')
      } finally {
        this.busy = ''
      }
    },
    selectImage(key, selection) {
      this.$set(this.imageOverrides, key, selection)
    },
    loadPhoto(assetId) {
      return this.api().getPhoto(this.draftId, assetId)
    },
    async applyImport() {
      if (!this.canApply) return
      this.busy = 'apply'
      this.error = ''
      try {
        await this.api().apply(this.draftId, {
          revision: this.preview.revision,
          resolutions: this.resolutions,
          images: this.images,
        })
        this.reset()
        this.$emit('applied')
      } catch (error) {
        if (error.response?.status === 409) {
          await this.refreshChangedPreview(error)
        } else {
          this.error = importError(error, 'Impossible de confirmer l’import.')
        }
      } finally {
        this.busy = ''
      }
    },
    async refreshChangedPreview(error) {
      const conflict = importError(
        error,
        'Le catalogue a changé depuis cet aperçu.'
      )
      try {
        this.acceptPreview(
          await this.api().preview(this.draftId, {
            resolutions: this.resolutions,
          }),
          true
        )
        this.tab = 0
        this.error = `${conflict} Vérifiez le nouvel aperçu avant de confirmer.`
      } catch (previewError) {
        this.error = importError(
          previewError,
          'Impossible d’actualiser l’aperçu. Relancez l’import.'
        )
      }
    },
    async close() {
      if (this.busy) return
      if (this.draftId) {
        this.busy = 'discard'
        try {
          await this.api().discard(this.draftId)
        } catch {
          // A draft that cannot be discarded immediately will expire on the server.
        }
      }
      this.reset()
    },
    reset() {
      Object.assign(this, initialState())
      this.$emit('input', false)
    },
    actionLabel(action) {
      return (
        {
          create: 'Ajouter',
          update: 'Mettre à jour',
          match: 'Associer',
          move: 'Déplacer',
        }[action] || action
      )
    },
    displayChange(value) {
      if (Number.isInteger(value)) return `${formatPrice(value / 100)} €`
      return value == null ? '—' : value
    },
  },
}
</script>

<style scoped>
.catalog-import-content {
  color: var(--se-color-text-body, #1f2933);
}

.catalog-import-file {
  overflow-wrap: anywhere;
}

.catalog-import-tabs {
  border-bottom: thin solid var(--se-color-border-soft, #e8edf3);
}

.catalog-import-tab-content {
  padding-top: var(--se-space-3, 12px);
}

.catalog-import-table {
  border: thin solid var(--se-color-border, #dfe5ee);
}

.catalog-import-amount {
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
}

.catalog-import-actions {
  flex-wrap: wrap;
  gap: var(--se-space-2, 8px);
}
</style>
