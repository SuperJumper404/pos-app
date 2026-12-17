<template>
  <Loading v-if="loading" />
  <CategoryForm v-else-if="category" :key="category.id" :category="category" />
  <v-container v-else>
    <v-alert type="error" text>Impossible de charger cette catégorie.</v-alert>
    <v-btn outlined color="primary" class="text-none" to="/categories">
      Retour aux catégories
    </v-btn>
  </v-container>
</template>

<script>
import Loading from '@/components/loading'
import CategoryForm from '@/components/categories/CategoryForm'

export default {
  components: { CategoryForm, Loading },
  middleware: 'auth',
  data: () => ({ loading: true, category: null }),
  async mounted() {
    try {
      const loaded = await this.$store.dispatch(
        'categories/getDetailCategory',
        this.$route.params.id
      )
      if (loaded)
        this.category = this.$store.get('categories/detailCategory')[0]
    } finally {
      this.loading = false
    }
  },
}
</script>
