import { useState } from 'react'
import { ArrowLeft, ArrowRight, Footprints, House, Map, PawPrint, Sparkles, X } from 'lucide-react'
import AnimatedOverlay from '@/components/AnimatedOverlay'

const steps = [
  { icon: House, eyebrow: 'WELCOME HOME', title: '小家，是每段旅行的起点', text: '书桌规划行程，月历安排日程，窗边看天气，展示柜收藏风景。走近家具按 E，也可以直接点击左侧功能入口。', tip: '先挑一个喜欢的动物形象，再去地球仪看看世界。' },
  { icon: Footprints, eyebrow: 'MOVE & LOOK', title: '按你的视角，自由走动', text: '键盘 WASD、方向键或左下方向盘移动；拖动画面环绕观察。右侧方向盘控制旋转和缩放，V 切换人称，G 查看全局。', tip: '手机可直接使用双方向盘，所有工具栏都能收起。' },
  { icon: Map, eyebrow: 'PLAN & ROAM', title: '计划、打卡与收藏会一起走', text: '在小屋保存的景点会生成漫游导航，打卡和收藏也会同步回来。行程、备忘与收藏先存本机，联网后自动同步。', tip: '需要帮忙时，找小柯基助手：答疑聊天，或让工作模式整理方案。' },
]

export default function WelcomeGuide({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [step, setStep] = useState(0)
  const current = steps[step]
  const Icon = current.icon
  const last = step === steps.length - 1
  return <AnimatedOverlay open={open} className="welcome-overlay" onEscape={onClose}>
    <section className="welcome-card" role="dialog" aria-modal="true" aria-labelledby="welcome-title">
      <header><span><PawPrint />萌宠旅行大师</span><button className="panel-close" onClick={onClose} aria-label="跳过欢迎引导"><X /></button></header>
      <div className="welcome-illustration" aria-hidden="true"><span /><Icon /></div>
      <div className="welcome-copy"><small>{current.eyebrow}</small><h2 id="welcome-title">{current.title}</h2><p>{current.text}</p><div><Sparkles /><span>{current.tip}</span></div></div>
      <footer>
        <div className="welcome-dots" aria-label={`第 ${step + 1} 步，共 ${steps.length} 步`}>{steps.map((item, index) => <i key={item.title} className={index === step ? 'active' : ''} />)}</div>
        <div className="welcome-actions">
          {step > 0 && <button className="welcome-back" onClick={() => setStep((value) => value - 1)}><ArrowLeft />上一步</button>}
          <button className="primary-panel-button" onClick={() => { if (last) onClose(); else setStep((value) => value + 1) }}>{last ? '开始旅行' : '下一步'}{last ? <PawPrint /> : <ArrowRight />}</button>
        </div>
      </footer>
    </section>
  </AnimatedOverlay>
}
