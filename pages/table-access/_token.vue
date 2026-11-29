<template>
  <v-container class="fill-height">
    <v-row justify="center" align="center">
      <v-col cols="12" sm="8" md="5" class="text-center">
        <Loading v-if="loading" />
        <v-alert v-else-if="error" outlined text type="error">
          {{ message }}
        </v-alert>
        <v-btn v-if="error && rescan" color="primary" class="text-none" to="/qr-scan-failed">
          Scanner à nouveau le QR code
        </v-btn>
        <v-btn v-else-if="error" color="primary" class="text-none" @click="startHandshake">
          Réessayer
        </v-btn>
      </v-col>
    </v-row>
  </v-container>
</template>

<script>
import Loading from '@/components/loading'
import { qrSessionError, tableResumePath } from '@/helpers/qrSessionBootstrap'

export default {
  components: { Loading },
  layout: 'empty',
  data() {
    return {
      loading: true,
      error: false,
      message: '',
      rescan: false,
      handshakeAttempt: 0,
    }
  },
  watch: {
    '$route.params.token'() {
      this.startHandshake()
    },
  },
  mounted() {
    this.startHandshake()
  },
  beforeDestroy() {
    this.handshakeAttempt++
  },
  methods: {
    async startHandshake() {
      const attempt = ++this.handshakeAttempt
      this.loading = true
      this.error = false
      this.message = ''

      try {
        const session = await this.$store.dispatch(
          'users/bootstrapTableAccess',
          this.$route.params.token
        )

        if (attempt !== this.handshakeAttempt) return
        this.loading = false
        this.$router.replace(tableResumePath(localStorage, session))
      } catch (error) {
        if (attempt !== this.handshakeAttempt) return
        this.loading = false
        this.error = true
        this.rescan = error.code === 'QR_RESCAN_REQUIRED'
        this.message = qrSessionError(error?.code).message
      }
    },
  },
}
</script>
