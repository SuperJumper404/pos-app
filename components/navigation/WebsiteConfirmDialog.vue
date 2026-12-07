<template>
  <v-dialog
    :value="Boolean(path)"
    max-width="420"
    aria-label="Ouvrir mon site web"
    @input="$event || $emit('close')"
  >
    <v-card class="se-modal">
      <v-card-title class="se-modal-title">
        Ouvrir votre site web ?
      </v-card-title>
      <v-card-text>Le site s’ouvrira dans un nouvel onglet.</v-card-text>
      <v-card-actions class="se-modal-actions">
        <v-spacer />
        <v-btn
          outlined
          class="se-modal-action se-modal-action--secondary text-none"
          @click="$emit('close')"
        >
          Annuler
        </v-btn>
        <v-btn
          depressed
          color="primary"
          class="se-modal-action se-modal-action--primary text-none"
          :href="websiteHref"
          target="_blank"
          rel="noopener noreferrer"
          @click="$emit('close')"
        >
          Ouvrir le site
          <v-icon right small>mdi-open-in-new</v-icon>
        </v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>

<script>
export default {
  props: {
    path: { type: String, default: '' },
  },
  computed: {
    websiteHref() {
      return this.path ? this.$router.resolve(this.path).href : undefined
    },
  },
}
</script>
