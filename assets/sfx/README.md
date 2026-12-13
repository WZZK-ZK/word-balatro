# 霓虹词场 · 拟音采样目录 (`assets/sfx/`)

本目录用于存放真实录制的桌面拟音采样（支持 `.ogg` / `.mp3` / `.wav`）。

游戏已升级为 **双轨混合音频引擎（Foley + Procedural Synth）**：
- **当前默认零依赖运行**：当 `manifest.json` 中 `"installed": []`（或对应文件未就绪）时，**不会发起任何多余网络请求（零 404 报错）**，自动无缝使用内置 Web Audio 程序化合成器音效。
- **填入真实拟音后自动生效**：只要把音频文件放入本目录并更新 `manifest.json`，引擎会自动解码到 `AudioBuffer` 缓存，在每次触发时附加 **±5% 随机音高抖动（Pitch Jitter）**、混响总线送出与温和动态压限，并保留细腻的连击和弦提示音层。

---

## 一、15 个核心拟音素材精准清单

| 槽位 Key | 推荐文件名 | 触发场景 | 建议时长 | 听感 / 搜索关键词建议 |
| :--- | :--- | :--- | :--- | :--- |
| `card_hover` | `card_hover.ogg` | 指针轻掠手牌 | `40~80ms` | 极轻的厚卡纸边缘摩挲声 (`card brush`, `paper slide soft`) |
| `card_select` | `card_select.ogg` | 选中抬起词牌 | `70~120ms` | 清脆干爽的硬卡纸拍桌面声 (`card snap`, `playing card flick`) |
| `card_deselect` | `card_deselect.ogg` | 取消选中放回 | `60~100ms` | 略闷的绒布放牌声 (`card place soft`, `paper thud`) |
| `card_deal` | `card_deal.ogg` | 发牌飞入 / 黑市翻新 | `90~160ms` | 洗牌/滑牌出鞘质感 (`card deal`, `card slide`) |
| `chip_thock` | `chip_thock.ogg` | 逐牌算分 / 筹码点火 | `80~140ms` | 厚实陶土筹码或实木敲击 (`poker chip clack`, `wooden thock`) |
| `joker_click` | `joker_click.ogg` | 小丑机关依次点火 | `90~160ms` | 黄铜机械锁扣 / 发条机关 (`brass latch click`, `clockwork click`) |
| `mult_slash` | `mult_slash.ogg` | 乘算倍率跳变 (`×Mult`) | `140~240ms` | 利落金属刀锋/拨弦斩击 (`metallic swipe`, `sword unsheathe short`) |
| `crit_chime` | `crit_chime.ogg` | 极速暴击 / QTE 连击 / 准确率亮起 | `150~260ms` | 通透水晶风铃 / 银铃点鸣 (`crystal chime`, `glass bell ping`) |
| `curse_shatter` | `curse_shatter.ogg` | 错词破咒 / Boss 火漆碎裂 | `220~380ms` | 暗色玻璃或火漆封印炸裂 (`glass shatter crisp`, `wax seal crack`) |
| `exorcism_bell` | `exorcism_bell.ogg` | 深渊宿敌词彻底洗白 | `350~550ms` | 低沉余韵青铜圣钟 (`bronze bell resonant`, `sanctuary bell`) |
| `impact_riser` | `impact_riser.ogg` | 大牌聚能撞击前抽空蓄力 | `120~200ms` | 短促空气倒吸升压 (`whoosh suction riser`, `short breath sweep`) |
| `impact_heavy` | `impact_heavy.ogg` | Surge / Nuke / Overkill 重击 | `260~450ms` | 沉稳重低音砸击桌面 (`heavy thud sub`, `bass impact tabletop`) |
| `impact_light` | `impact_light.ogg` | 普通合分落地 / 补刀过关 | `120~200ms` | 干净利落的木桌轻锤 (`wood desk thump`, `soft stamp hit`) |
| `coin_clink` | `coin_clink.ogg` | 过关发薪 / 黑市购买 / 金币滚入 | `80~160ms` | 实心黄铜或陶瓷金币碰撞 (`brass coin clink`, `ceramic token clink`) |
| `error_thud` | `error_thud.ogg` | 答错 / 留手诅咒扣分 | `140~220ms` | 低沉闷响提醒（避免刺耳蜂鸣） (`dull thud muted`, `low wooden knock`) |

---

## 二、免费可商用（CC0）音频获取渠道

1. **Kenney Audio Packs（最省心，全套 CC0 免署名）**
   - *Casino Audio*（内含高质量 `cardSlide` / `cardPlace` / `chipLay`）
   - *UI Audio* & *RPG Audio*（金属扣、翻书、钱币声）
2. **Freesound.org（筛选 License: Creative Commons 0）**
   - 直接用上表右侧英文关键词检索 `.wav` / `.ogg` 原声，并用 Audacity 裁去前导静音、归一化至 `-3dB`、导出为 OGG Vorbis（体积小、网页秒解码）。
3. **Sonniss GDC Game Audio Bundles**
   - 历年免费商用捆绑包，适合挑选拟真纸牌摩擦、玻璃碎裂与沉重木桌冲击采样。
4. **AI 拟音辅助（如 ElevenLabs Sound Effects）**
   - 若想统一成“暗黑手账木桌 + 黄铜 + 火漆碎裂”同一声场，可直接按英文关键词生成后裁剪为 15 个短采样。

---

## 三、两步启用真实拟音

1. 将下载好的音频文件按上表文件名放入本目录（例如 `assets/sfx/card_select.ogg`；如果用 `.mp3` 或 `.wav`，请同步修改 `manifest.json` 中 `"samples"` 对应后缀）。
2. 打开 [manifest.json](./manifest.json)：
   - 若只放了部分音效（例如先试纸牌和筹码），把已放好的 key 填入 `"installed"`：
     ```json
     "installed": ["card_select", "card_deal", "chip_thock", "coin_clink"]
     ```
     其余未放的槽位会**自动回退**到内置合成器音效，互不干扰。
   - 若 15 个文件已全部放齐，直接写成：
     ```json
     "installed": ["*"]
     ```
3. 刷新游戏页面，悬停右上角 🔊 按钮即可看到当前已加载的真实拟音数量（例如 `已加载 15/15 个真实拟音采样`）。
