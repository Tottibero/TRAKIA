import { readonly, shallowRef, type Ref } from 'vue'
import { useRouter } from 'vue-router'
import { getOpenWorkoutExecution } from './api/execution'
import { openWorkoutExecutionRecoveryLocation } from './online-execution-block-routing'

export function useWorkoutExecutionRecovery(sessionName: Ref<string | undefined>) {
  const router = useRouter()
  const isRecovering = shallowRef(false)
  const message = shallowRef<string | null>(null)
  const isError = shallowRef(false)

  async function recover() {
    if (isRecovering.value) return
    isRecovering.value = true
    message.value = null
    isError.value = false

    try {
      const response = await getOpenWorkoutExecution()
      const location = openWorkoutExecutionRecoveryLocation(response, sessionName.value)
      if (location) {
        await router.push(location)
        return
      }

      isError.value = response.state === 'other_device'
      message.value =
        response.state === 'other_device'
          ? 'Hay una ejecución abierta en otro dispositivo. Continúa desde ese dispositivo.'
          : 'No hay una ejecución abierta para recuperar. Puedes reintentar la carga del detalle.'
    } catch {
      isError.value = true
      message.value = 'No se pudo comprobar si hay una ejecución abierta. Revisa la conexión y reintenta.'
    } finally {
      isRecovering.value = false
    }
  }

  return {
    isError: readonly(isError),
    isRecovering: readonly(isRecovering),
    message: readonly(message),
    recover,
  }
}
