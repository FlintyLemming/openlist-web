/**
 * Dev-only component gallery at /@dev/ui (never imported by production builds).
 * Its demo labels are sample content, not product UI, so they stay out of the dictionaries.
 */
import { createSignal, For, Show, type JSX } from 'solid-js'
import { setThemeMode, themeMode, type ThemeMode } from '~/state/theme'
import { Button, IconButton } from '~/ui/Button'
import { Badge, InfoBar, ProgressBar, Spinner, StatusDot } from '~/ui/Feedback'
import { Checkbox, Radio, Select, Switch, TextInput } from '~/ui/Field'
import { FileIcon, fileIconKinds, type FileIconKind } from '~/ui/FileIcon'
import { Icon, iconNames } from '~/ui/Icon'
import { Dialog, confirmDialog, promptDialog } from '~/ui/Dialog'
import { Markdown } from '~/ui/Markdown'
import { openMenu } from '~/ui/Menu'
import { toast } from '~/ui/Toast'
import { VirtualList } from '~/ui/VirtualList'
import { Segmented } from '~/ui/Segmented'

const css = `
.g { min-height: 100%; padding-bottom: 40px; background: var(--canvas); }
.g-head { height: var(--h-top); display: flex; align-items: center; gap: 12px; padding: 0 16px; border-bottom: 1px solid var(--line2); }
.g-head b { font-size: 15px; font-weight: 600; }
.g-sec { padding: 16px 16px 2px; }
.g-sec h2 { margin: 0 0 8px; font-size: 12px; font-weight: 500; color: var(--t3); }
.g-row { display: flex; align-items: center; flex-wrap: wrap; gap: 8px 14px; margin-bottom: 12px; }
.g-bar { display: flex; align-items: center; gap: 6px; padding: 0 10px; margin-bottom: 12px; border: 1px solid var(--line2); white-space: nowrap; overflow: hidden; }
.g-bar.tool { height: var(--h-tool); }
.g-bar.addr { height: var(--h-addr); }
.g-sep { width: 1px; height: 18px; margin: 0 4px; flex-shrink: 0; background: var(--line2); }
.g-sp { flex: 1; }
.g-pb { display: flex; align-items: center; gap: 8px; width: 240px; }
.g-pb span { width: 36px; text-align: right; font-size: 12px; color: var(--t2); font-variant-numeric: tabular-nums; }
.g-side { width: 214px; padding: 8px 6px; background: var(--panel); border: 1px solid var(--line2); }
.g-ti { height: 28px; display: flex; align-items: center; gap: 6px; padding: 0 8px; border-radius: var(--radius-md); }
.g-ti em { margin-left: auto; font-style: normal; font-size: 11.5px; color: var(--t3); }
.g-ti.on { background: var(--sel); color: var(--sel-text); font-weight: 500; }
.g-tiles { display: grid; grid-template-columns: repeat(auto-fill, minmax(92px, 1fr)); gap: 8px; }
.g-tile { display: flex; flex-direction: column; align-items: center; gap: 6px; padding: 10px 4px 8px; border: 1px solid var(--line2); border-radius: var(--radius-lg); font-size: 12px; color: var(--t2); }
.g-icons { display: grid; grid-template-columns: repeat(auto-fill, minmax(132px, 1fr)); gap: 0 8px; }
.g-icon { height: 28px; display: flex; align-items: center; gap: 8px; font-size: 12px; }
.g-icon .icon { color: var(--t2); }
.g-vl { height: 280px; width: 320px; border: 1px solid var(--line2); }
.g-vl-row { height: 28px; display: flex; align-items: center; padding: 0 10px; border-bottom: 1px solid var(--row-line); }
.g-md { max-width: 520px; padding: 10px 14px; border: 1px solid var(--line2); }
`

function Section(props: { title: string; children: JSX.Element }) {
  return (
    <section class="g-sec">
      <h2>{props.title}</h2>
      {props.children}
    </section>
  )
}

const kindName: Record<FileIconKind, string> = {
  folder: '文件夹', video: '视频', audio: '音频', image: '图片', archive: '压缩包', pdf: 'PDF',
  doc: '文档', text: '文本', other: '其他', nas: '本地存储', cloud: '网盘',
}

export function UiGallery() {
  const [view, setView] = createSignal<'list' | 'grid'>('list')
  const [filter, setFilter] = createSignal('all')
  const [name, setName] = createSignal('新建文件夹')
  const [query, setQuery] = createSignal('')
  const [link, setLink] = createSignal('magnet:?xt=urn:btih:9f3c5d0e…e21a&dn=Big.Buck.Bunny.2160p')
  const [cleanup, setCleanup] = createSignal('after')
  const [overwrite, setOverwrite] = createSignal(false)
  const [asTask, setAsTask] = createSignal(true)
  const [downloader, setDownloader] = createSignal('aria2')
  const [ldap, setLdap] = createSignal(true)
  const [spinKey, setSpinKey] = createSignal(0)
  const [notice, setNotice] = createSignal(true)
  const [dlgOpen, setDlgOpen] = createSignal(false)
  const [lastResult, setLastResult] = createSignal('')
  const demoMenu = (anchor: { x: number; y: number } | DOMRect) =>
    openMenu(anchor, [
      { id: 'open', label: '打开', icon: 'folder-tree', shortcut: 'Enter', onSelect: () => toast.info('打开') },
      { id: 'dl', label: '下载', icon: 'download', onSelect: () => toast.success('已开始下载') },
      { separator: true },
      { id: 'ren', label: '重命名', icon: 'edit', shortcut: 'F2', onSelect: () => toast.info('重命名') },
      { id: 'share', label: '分享', icon: 'share', disabled: true, onSelect: () => {} },
      { separator: true },
      { id: 'del', label: '删除', icon: 'delete', danger: true, shortcut: 'Del', onSelect: () => toast.error('已删除 1 个项目', { label: '撤销', onClick: () => toast.info('已撤销') }) },
    ])

  return (
    <div class="g">
      <style>{css}</style>
      <header class="g-head">
        <b>UI 画廊</b>
        <span class="g-sp" />
        <Segmented<ThemeMode>
          value={themeMode()}
          items={[{ value: 'system', label: '跟随系统' }, { value: 'light', label: '亮色' }, { value: 'dark', label: '暗色' }]}
          onChange={setThemeMode}
        />
      </header>

      <Section title="文件页工具栏 · 地址行">
        <div class="g-bar addr">
          <IconButton icon="back" label="后退" />
          <IconButton icon="forward" label="前进" disabled />
          <TextInput value={query()} onInput={setQuery} placeholder="搜索当前文件夹" style={{ flex: 1 }} />
          <IconButton icon="refresh" label="刷新" />
        </div>
        <div class="g-bar tool">
          <Button variant="primary" icon="upload" caret>上传</Button>
          <Button icon="plus" caret>新增</Button>
          <span class="g-sep" />
          <Button icon="download">下载</Button>
          <Button icon="edit">重命名</Button>
          <Button icon="copy">复制到</Button>
          <Button icon="move">移动到</Button>
          <Button icon="delete">删除</Button>
          <Button icon="share">分享</Button>
          <Button caret>更多</Button>
          <span class="g-sp" />
          <Segmented
            value={view()}
            items={[{ value: 'list', icon: 'list', title: '列表' }, { value: 'grid', icon: 'grid', title: '网格' }]}
            onChange={setView}
          />
        </div>
      </Section>

      <Section title="传输页工具栏">
        <div class="g-bar tool">
          <Button variant="primary" icon="plus">新增下载</Button>
          <span class="g-sep" />
          <Button icon="retry" disabled>重试</Button>
          <Button icon="stop" disabled>取消</Button>
          <Button icon="delete" disabled>删除</Button>
          <Button icon="broom" caret>清除已完成</Button>
          <span class="g-sp" />
          <Segmented
            value={filter()}
            items={[{ value: 'all', label: '全部' }, { value: 'run', label: '进行中' }, { value: 'fail', label: '失败' }, { value: 'done', label: '已完成' }]}
            onChange={setFilter}
          />
        </div>
      </Section>

      <Section title="按钮">
        <div class="g-row">
          <Button>取消</Button>
          <Button variant="primary">确定</Button>
          <Button variant="danger" icon="delete">删除</Button>
          <Button variant="ghost" icon="more">更多</Button>
          <Button icon="retry" disabled>重试</Button>
          <Button variant="primary" icon="upload" disabled>上传</Button>
        </div>
        <div class="g-row">
          <IconButton icon="refresh" label="刷新" />
          <IconButton icon="plus" label="新增" variant="primary" />
          <IconButton icon="delete" label="删除" variant="danger" />
          <IconButton icon="close" label="关闭" variant="ghost" />
          <IconButton icon="moon" label="主题" variant="ghost" />
          <IconButton icon="forward" label="前进" disabled />
        </div>
      </Section>

      <Section title="表单">
        <div class="g-row">
          <TextInput value={name()} onInput={setName} />
          <TextInput value="" onInput={() => {}} placeholder="占位文字" />
          <TextInput value="禁用状态" onInput={() => {}} disabled />
          <TextInput value={link()} onInput={setLink} mono style={{ width: '360px' }} />
        </div>
        <div class="g-row">
          <Select
            value={cleanup()}
            options={[{ value: 'after', label: '转存成功后删除' }, { value: 'keep', label: '保留临时文件' }, { value: 'now', label: '立即删除' }]}
            onChange={setCleanup}
          />
          <Select value="x" options={[{ value: 'x', label: '不可选' }]} onChange={() => {}} disabled />
        </div>
        <div class="g-row">
          <Checkbox checked={overwrite()} onChange={setOverwrite} label="覆盖同名文件" />
          <Checkbox checked={asTask()} onChange={setAsTask} label="作为任务上传" />
          <Checkbox checked={false} indeterminate onChange={() => {}} label="部分选中" />
          <Checkbox checked={false} onChange={() => {}} label="禁用" disabled />
          <Checkbox checked onChange={() => {}} label="禁用且选中" disabled />
        </div>
        <div class="g-row">
          <For each={['aria2', 'qBittorrent', 'HTTP']}>
            {(d) => <Radio name="dl" checked={downloader() === d} onChange={() => setDownloader(d)} label={d} />}
          </For>
          <Radio checked={false} onChange={() => {}} label="禁用" disabled />
        </div>
        <div class="g-row">
          <Switch checked={ldap()} onChange={setLdap} label="使用 LDAP 登录" />
          <Switch checked={!ldap()} onChange={(v) => setLdap(!v)} />
          <Switch checked onChange={() => {}} label="禁用" disabled />
        </div>
      </Section>

      <Section title="反馈">
        <div class="g-row">
          <div class="g-pb"><ProgressBar value={42} /><span>42%</span></div>
          <div class="g-pb"><ProgressBar value={42} tone="teal" /><span>5/12</span></div>
          <div class="g-pb"><ProgressBar value={100} tone="green" /><span>100%</span></div>
        </div>
        <div class="g-row">
          <span style={{ display: 'inline-flex', 'align-items': 'center', gap: '6px' }}>传输 <Badge n={3} /></span>
          <Badge n={12} />
          <Badge n={120} />
          <Button onClick={() => setSpinKey((k) => k + 1)}>重新加载</Button>
          <Show when={spinKey() + 1} keyed>
            {(_remount) => <Spinner />}
          </Show>
        </div>
        <div class="g-row" style={{ 'align-items': 'flex-start' }}>
          <div class="g-side">
            <div class="g-ti"><StatusDot on />aria2<em>1.37.0</em></div>
            <div class="g-ti on"><StatusDot on />qBittorrent<em>5.0.2</em></div>
            <div class="g-ti"><StatusDot on={false} />Transmission<em>未配置</em></div>
          </div>
          <div style={{ flex: 1, 'min-width': '320px' }}>
            <Show when={notice()} fallback={<Button onClick={() => setNotice(true)}>显示公告</Button>}>
              <InfoBar onClose={() => setNotice(false)}>
                欢迎使用 OpenList。这是一条可以关闭的公告，内容来自站点设置，<a href="#notice">支持 Markdown 链接</a>。
              </InfoBar>
            </Show>
          </div>
        </div>
      </Section>

      <Section title="浮层 · 菜单 · 提示">
        <div class="g-row">
          <Button variant="primary" onClick={() => setDlgOpen(true)}>打开对话框</Button>
          <Button onClick={async () => setLastResult(String(await confirmDialog({ title: '删除', message: '确定要删除选中的 3 个项目吗？', okText: '删除', danger: true })))}>确认框</Button>
          <Button onClick={async () => setLastResult(String(await promptDialog({ title: '重命名', label: '新名称', initial: 'Big.Buck.Bunny.mp4', selectBase: true, validate: (v) => (v.includes('/') ? '名称不能包含 /' : null) })))}>输入框</Button>
          <Button caret onClick={(e) => demoMenu(e.currentTarget.getBoundingClientRect())}>菜单</Button>
          <span style={{ padding: '6px 14px', border: '1px dashed var(--line)' }} onContextMenu={(e) => { e.preventDefault(); demoMenu({ x: e.clientX, y: e.clientY }) }}>右键此处</span>
          <Button onClick={() => toast.info('已复制链接')}>提示</Button>
          <Button onClick={() => toast.success('上传完成', { label: '查看', onClick: () => {} })}>带操作</Button>
          <Button onClick={() => toast.error('网络错误，请重试')}>错误</Button>
          <span>结果：{lastResult()}</span>
        </div>
        <Dialog open={dlgOpen()} title="新增下载" width={560} onClose={() => setDlgOpen(false)} onConfirm={() => setDlgOpen(false)}>
          <TextInput value={link()} onInput={setLink} mono style={{ width: '100%' }} />
          <p style={{ color: 'var(--t3)', 'font-size': '12px' }}>按 Esc 关闭，Enter 确定。</p>
        </Dialog>
      </Section>

      <Section title="虚拟列表（10000 行）· Markdown">
        <div class="g-row" style={{ 'align-items': 'flex-start' }}>
          <VirtualList class="g-vl" count={10000} rowHeight={28} renderRow={(i) => <div class="g-vl-row">第 {i + 1} 行</div>} />
          <div class="g-md">
            <Markdown source={'## 公告\n\n欢迎使用 **OpenList**，详见 [文档](https://example.com)。\n\n- 条目一\n- `代码`\n\n<script>alert(1)</script>'} />
          </div>
        </div>
      </Section>

      <Section title="文件图标（48px / 16px）">
        <div class="g-tiles">
          <For each={fileIconKinds}>
            {(k) => (
              <div class="g-tile">
                <FileIcon kind={k} size={48} />
                <FileIcon kind={k} />
                {kindName[k]}
              </div>
            )}
          </For>
        </div>
      </Section>

      <Section title="界面图标（16px）">
        <div class="g-icons">
          <For each={iconNames}>
            {(n) => (
              <div class="g-icon">
                <Icon name={n} />
                {n}
              </div>
            )}
          </For>
        </div>
      </Section>
    </div>
  )
}
