<template>
  <v-form ref="form" v-model="valid" @submit.prevent="submit">
    <v-text-field
      v-model="form.name"
      label="Nom de l'étape"
      :rules="[
        (value) => !!String(value || '').trim() || 'Le nom est requis',
        (value) =>
          String(value || '').trim().length <= 255 ||
          'La longueur maximale est de 255 caractères.',
      ]"
      counter="255"
      maxlength="255"
      required
    ></v-text-field>
    <v-textarea
      v-model="form.description"
      label="Description"
      :rules="[
        (value) =>
          String(value || '').length <= 512 ||
          'La longueur maximale est de 512 caractères.',
      ]"
      rows="2"
      counter="512"
      maxlength="512"
      auto-grow
    ></v-textarea>
    <v-switch
      v-if="showActive"
      v-model="form.active"
      label="Étape active"
      color="success"
      inset
    ></v-switch>
    <v-checkbox
      v-model="form.allow_repeated_choices"
      label="Autoriser plusieurs fois le même choix"
      :disabled="saving"
    ></v-checkbox>
    <slot :allow-repeated-choices="form.allow_repeated_choices"></slot>
    <div class="d-flex justify-end" :class="{ 'se-modal-actions': showCancel }">
      <v-btn
        v-if="showCancel"
        class="text-none se-modal-action se-modal-action--secondary"
        :disabled="saving"
        @click="$emit('cancel')"
      >
        <v-icon left>mdi-close</v-icon>
        Annuler
      </v-btn>
      <v-btn
        color="primary"
        class="text-none"
        :class="{ 'se-modal-action se-modal-action--primary': showCancel }"
        type="submit"
        :loading="saving"
        :disabled="!valid"
      >
        <v-icon v-if="showCancel" left>mdi-content-save</v-icon>
        Enregistrer
        <v-icon v-if="!showCancel" small right>mdi-content-save</v-icon>
      </v-btn>
    </div>
  </v-form>
</template>

<script>
export default {
  name: 'StepEditor',
  props: {
    value: {
      type: Object,
      default: null,
    },
    saving: {
      type: Boolean,
      default: false,
    },
    showCancel: {
      type: Boolean,
      default: false,
    },
    showActive: {
      type: Boolean,
      default: true,
    },
  },
  data() {
    return {
      valid: false,
      form: {
        name: '',
        description: '',
        active: true,
        allow_repeated_choices: false,
      },
    }
  },
  watch: {
    value: {
      immediate: true,
      deep: true,
      handler(value) {
        this.form = {
          name: (value && value.name) || '',
          description: (value && value.description) || '',
          active: value ? value.active !== false : true,
          allow_repeated_choices: value?.allow_repeated_choices === true,
        }
      },
    },
  },
  methods: {
    submit() {
      if (this.saving || !this.$refs.form.validate()) return
      const data = {
        name: this.form.name.trim(),
        description: this.form.description
          ? this.form.description.trim()
          : null,
      }
      const previouslyAllowed = this.value?.allow_repeated_choices === true
      if (!this.value || this.form.allow_repeated_choices !== previouslyAllowed) {
        data.allow_repeated_choices = this.form.allow_repeated_choices
      }
      if (this.showActive) data.active = this.form.active
      this.$emit('save', data)
    },
  },
}
</script>
