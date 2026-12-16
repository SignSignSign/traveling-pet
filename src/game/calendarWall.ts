import * as THREE from 'three'
import { WORLD } from './config'
import { getFestivals, getLunarLabel } from '@/lib/calendar'

function createCalendarTexture() {
  const canvas = document.createElement('canvas')
  canvas.width = 640
  canvas.height = 700
  const context = canvas.getContext('2d')
  if (!context) return new THREE.CanvasTexture(canvas)
  const today = new Date()
  const year = today.getFullYear()
  const month = today.getMonth()
  const firstWeekday = new Date(year, month, 1).getDay()
  const dayCount = new Date(year, month + 1, 0).getDate()
  const font = 'Nemo Georgia, "Noto Serif SC Variable", "Noto Serif SC", "Source Han Serif SC", "Songti SC", serif'

  context.fillStyle = '#f8f6ef'
  context.fillRect(0, 0, canvas.width, canvas.height)
  context.strokeStyle = '#e6e1d6'
  context.lineWidth = 3
  context.strokeRect(8, 8, canvas.width - 16, canvas.height - 16)

  context.textBaseline = 'middle'
  context.textAlign = 'left'
  context.fillStyle = '#d95763'
  context.font = `700 38px ${font}`
  context.fillText(`${month + 1}月`, 38, 62)
  context.fillStyle = '#7a7a73'
  context.font = `500 25px ${font}`
  context.fillText(getLunarLabel(today), 158, 63)

  context.textAlign = 'center'
  context.font = `600 25px ${font}`
  const weekdays = ['日', '一', '二', '三', '四', '五', '六']
  weekdays.forEach((weekday, index) => {
    context.fillStyle = index === 0 ? '#c76a6d' : '#676861'
    context.fillText(weekday, 80 + index * 80, 142)
  })

  for (let day = 1; day <= dayCount; day += 1) {
    const index = firstWeekday + day - 1
    const column = index % 7
    const row = Math.floor(index / 7)
    const x = 80 + column * 80
    const y = 215 + row * 77
    const isToday = day === today.getDate()
    if (isToday) {
      context.beginPath()
      context.fillStyle = '#e4656c'
      context.arc(x, y, 28, 0, Math.PI * 2)
      context.fill()
    }
    context.fillStyle = isToday ? '#fffaf0' : column === 0 ? '#b85f65' : '#464740'
    context.font = `600 29px ${font}`
    context.fillText(`${day}`, x, y + 1)
    if (!isToday && getFestivals(new Date(year, month, day)).length) {
      context.beginPath()
      context.fillStyle = '#d99078'
      context.arc(x, y + 28, 3.5, 0, Math.PI * 2)
      context.fill()
    }
  }

  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = 4
  return texture
}

export function createCalendarWallSticker() {
  const group = new THREE.Group()
  group.name = 'calendar-wall-sticker'
  group.position.set(WORLD.calendarPosition.x, 1.5, WORLD.calendarPosition.z)
  group.rotation.y = Math.PI

  const backing = new THREE.Mesh(
    new THREE.BoxGeometry(1.16, 1.3, 0.035),
    new THREE.MeshStandardMaterial({ color: 0xe5dfd1, roughness: 1 }),
  )
  backing.position.z = -0.025
  backing.castShadow = true
  group.add(backing)

  const paper = new THREE.Mesh(
    new THREE.PlaneGeometry(1.12, 1.26),
    new THREE.MeshStandardMaterial({ map: createCalendarTexture(), roughness: 1, side: THREE.FrontSide }),
  )
  paper.name = 'calendar-wall-paper'
  group.add(paper)

  const pinMaterial = new THREE.MeshStandardMaterial({ color: 0xb85d58, roughness: 0.65 })
  for (const side of [-1, 1]) {
    const pin = new THREE.Mesh(new THREE.SphereGeometry(0.035, 12, 8), pinMaterial)
    pin.position.set(side * 0.45, 0.54, 0.028)
    group.add(pin)
  }
  return group
}
