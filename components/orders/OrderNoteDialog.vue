<template>
  <v-dialog v-model="open" max-width="460">
    <template #activator="{ on, attrs }">
      <v-btn outlined small class="text-none" :disabled="disabled" v-bind="attrs" v-on="on">
        <v-icon small left>mdi-note-text-outline</v-icon>
        {{ value ? 'Note ajoutée' : 'Note' }}
      </v-btn>
    </template>
    <v-card>
      <v-card-title>Note à la commande</v-card-title>
      <v-card-text>
        <v-textarea v-model="draft" label="Note" rows="3" outlined auto-grow hide-details />
      </v-card-text>
      <v-card-actions>
        <v-spacer />
        <v-btn text @click="open = false">Annuler</v-btn>
        <v-btn color="primary" text @click="save">Valider</v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>

<script>
export default {
  props: {
    value: { type: String, default: '' },
    disabled: { type: Boolean, default: false },
  },
  data() {
    return { open: false, draft: '' }
  },
  watch: {
    open(open) {
      if (open) this.draft = this.value || ''
    },
  },
  methods: {
    save() {
      this.$emit('input', this.draft)
      this.open = false
    },
  },
}
</script>
