import { tracks, type MusicScene } from '../audio/music.ts'
import { canWear, costumes, defaultCostume, type Costume } from '../core/wardrobe.ts'
import type { Profile } from '../core/model.ts'
import { icon, walkAtlas } from './art.ts'

export function mioRoomView(profile: Profile, music: boolean, preview?: MusicScene) {
  const current = profile.home.costume ?? defaultCostume
  const tabs = `<div class="button-row tab-row"><button type="button" data-cmd="mio-room" aria-pressed="${!music}" class="${music ? '' : 'primary'}">外見</button>
    <button type="button" data-cmd="mio-room:music" aria-pressed="${music}" class="${music ? 'primary' : ''}">BGM鑑賞</button></div>`
  const content = music ? Object.entries(tracks).map(([id, track]) =>
    `<button type="button" class="item-row" data-cmd="audition:${id}" aria-pressed="${preview === id}">
      <span class="row-name">${track.name}<small>${track.scene}</small></span><small>${preview === id ? '再生中' : '聴く'}</small></button>`).join('')
    : (Object.keys(costumes) as Costume[]).map(id => {
      const entry = costumes[id]
      const open = canWear(profile, id)
      return `<button type="button" class="item-row wardrobe-entry" data-cmd="wear:${id}" ${!open || current === id ? 'disabled' : ''}>
        ${icon(walkAtlas(id), 0)}<span class="row-name">${entry.name}<small>${entry.description}</small></span>
        <small>${current === id ? '着用中' : open ? '着替える' : '未解放'}</small></button>`
    }).join('')
  return `${tabs}<div class="item-list">${content}
    ${music && preview ? '<button type="button" data-cmd="audition:stop">鑑賞を終える</button>' : ''}</div>
    ${music && (!profile.settings.sound || !profile.settings.music) ? '<p class="muted">音量は設定のBGMから調整できます。</p>' : ''}`
}
