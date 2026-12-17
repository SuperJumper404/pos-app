<template>
  <CategoryForm />
</template>

<script>
import CategoryForm from '@/components/categories/CategoryForm'

export default {
  components: { CategoryForm },
  middleware: 'auth',
}
</script>
