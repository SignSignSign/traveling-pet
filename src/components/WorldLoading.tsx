import AppLoading from '@/components/AppLoading'

export default function WorldLoading({ progress, label }: { progress: number; label: string }) {
  return <div className="world-loading-layer"><AppLoading label={label} progress={progress} /></div>
}
