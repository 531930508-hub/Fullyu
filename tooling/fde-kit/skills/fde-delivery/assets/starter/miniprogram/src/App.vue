<script setup lang="ts">
defineOptions({ name: 'FdeMiniApp' })
</script>
<style>
page { background: #f7f4ef; color: #302a26; font-family: 'PingFang SC', sans-serif; --brand: #725346; --muted: #746b64; --border: #e8e0d8; }
.screen-body { padding: 24px; }
.hero-title { font-size: 28px; font-weight: 600; line-height: 1.4; margin-bottom: 12px; }
.muted { color: var(--muted); font-size: 14px; line-height: 1.8; }
.card { background: #fff; padding: 24px; border: 1px solid var(--border); border-radius: 16px; margin-top: 24px; }
button.primary { background: var(--brand); color: #fff; margin-top: 20px; font-size: 16px; }
button.secondary { background: #fff; color: var(--brand); margin-top: 12px; font-size: 16px; }
.error { color: #a52828; font-size: 14px; margin-top: 16px; line-height: 1.7; }
.link { color: var(--brand); text-decoration: underline; }
.legal { white-space: pre-wrap; font-size: 14px; line-height: 1.9; }
</style>
