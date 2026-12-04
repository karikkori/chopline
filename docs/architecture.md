# Chopline アーキテクチャとインターフェース

## 目的

ブラウザ固有のAPIをコアから排除し、将来的にJUCEのスタンドアロンアプリやMIDIエフェクトで同じ判断ロジックを使えるようにする。UIは「入力を集める」「結果を描画する」ことに限定し、音楽理論やMIDIファイル形式の知識を持たない。

## レイヤー

```text
Controller / View
        |
        v
ChordService (application)
        |
        +--> parseChord
        +--> generateVoicings
        +--> createMidiComposition
        +--> encodeMidiFile
        |
        +--> AudioPreviewPort
        +--> MidiFileSink
        +--> SheetDataSink
```

依存は外側から内側へ向かう。`core/`、`application/`、`ports/` はDOM、Web Audio、Blob、ダウンロード、DAW APIを参照しない。

## 主要IF

### 1. コード生成

```js
ChordService.generate({
  chordName: string,
  includeRoot: boolean,
  omitFifth: boolean,
  bassTone: 'any' | 'root' | 'third' | 'fifth',
  omitFifth: boolean,
  positionMode: 'all' | 'open' | 'closed'
})
```

戻り値:

```js
{
  chord: ParsedChord,
  options: VoicingOptions,
  voicings: Voicing[]
}
```

`bassTone`は最低音をルート／3度／5度に制約できる。おまかせは低いフレット位置を優先し、開放弦＋高フレットは除外、広いストレッチや隣接弦のフレット差は減点する。`ParsedChord`にはルート、品質、インターバル、任意の最低音指定が含まれる。`Voicing`には4コースのフレット、MIDIノート、音名、コードトーン名、ルート有無、ポジション、省略トーンが含まれる。指板図からの直接編集は`createCustomVoicing`で`Voicing`を作り、`recognizeChord`が推定コードを返す。推定不能時は`Custom`を保持し、シーケンス・MIDI・楽譜出力も同じCustomボイシングを利用する。`omitFifth`は完全5度だけを除外し、`Cmaj7(9)`ではC・E・B・Dだけを残す。ディミニッシュの♭5やオーギュメントの♯5はコードの定義音なので除外しない。識別に必要なトーンが5音あって4コースに収まらない場合は、`ChordService.generate`がルート省略→完全5度省略→その両方の順に再試行し、最初に見つかったボイシングを返す。最低音にルートを指定している場合はルートを自動省略しない。

### 2. MIDIイベント生成

```js
ChordService.compose(generation, voicingId, {
  bpm: number,
  durationBeats: number,
  repeats: number,
  arpeggioDirection: 'none' | 'up' | 'down' | 'updown'
})
```

戻り値はブラウザに依存しない`MidiComposition`。

```js
{
  format: 1,
  ppq: number,
  rootMode: 'rooted' | 'rootless' | 'mixed',
  bpm: number,
  microsecondsPerQuarter: number,
  duration: { beats, ticks, gateTicks, gateRatio },
  arpeggio: { directions: readonly string[] },
  repeats: number,
  totalTicks: number,
  markers: [{ tick, text }],
  tracks: [{
    name: string,
    channel: number,       // 0-based
    events: [{ tick, type: 'noteOn' | 'noteOff', note, velocity }]
  }]
}
```

### 3. シーケンス生成

```js
ChordService.composeSequence(
  [{ id, generation, voicingId }],
  Array(16 * bars).fill(null), // 各要素はスロットIDまたはnull（休符）
  { bpm, durationBeats, bars, repeats, gateRatio },
  ['none' | 'up' | 'down' | 'updown'] // ステップごとの解決済みアルペジオ方向
)
```

`createSequenceComposition`は1～16小節・4/4・1小節あたり16分音符16ステップの`MidiComposition`を生成する。スロットごとにルート有無・ポジションを持てるため、混在した進行では`rootMode: 'mixed'`になる。`durationBeats`はノート長で、ステップ位置とは独立。各コースは単音なので、次のトリガーで前の音を切り、最後の音の末尾まで`totalTicks`を延ばす。小節数変更時は既存ステップを先頭から保持し、拡張時は休符で埋める。

`core/arpeggio.js`はコード1つ分の発音順と間隔を決める純粋関数。`none`は同時ストロークを維持し、`up` / `down` / `updown`は短いプラックに分ける。シーケンスでは、次にコードがあるステップまでの間隔を`windowTicks`として渡し、音価が長くてもアルペジオの最後の発音と終了が次のコードより前になるようにする。各ステップの方向はControllerが解決して`SequenceStep.arpeggio`として渡し、コアは方向の検証とイベント生成だけを行う。

### 4. MIDIファイル出力

```js
ChordService.export(composition, generation)
// => { bytes: Uint8Array, filename: string }
```

`encodeMidiFile`は純粋なバイト生成関数。将来JUCE内でSMFを書き出す場合もそのまま利用できる。MIDIエフェクトがDAWへリアルタイム送信する場合は、ファイルへエンコードせず`MidiComposition`を直接JUCEメッセージへ変換する。

### 5. 音声試聴ポート

```js
/**
 * @typedef {object} AudioPreviewPort
 * @property {(composition: MidiComposition) => Promise<number>} play 再生秒数を返す
 * @property {() => void} stop
 */
```

Web版は`WebAudioPreview`が実装する。ネイティブ版ではオフラインレンダラー、内蔵シンセ、DAWトランスポートのいずれかに差し替えられる。単体コード試聴は`ChordService.compose`で選択中スロットの`MidiComposition`を作り、同じポートで再生する。音価は単体試聴とシーケンスで共有し、シーケンスでは16分音符のステップ位置を変えずにノート長だけを延ばせる。

### 6. MIDI保存ポート

```js
/**
 * @typedef {object} MidiFileSink
 * @property {(bytes: Uint8Array, filename: string) => void} save
 */
```

Web版は`BrowserMidiDownload`。JUCE版は`juce::FileOutputStream`などに置き換える。

### 7. 楽譜データ保存ポート

```js
/**
 * @typedef {object} SheetDataSink
 * @property {(content: string, filename: string, mime: string) => void} save
 */
```

`createMusicXml`は五線譜の音名・音価・4ボイスと、TABの弦番号・フレットを同じMusicXML 4.0に含める。アルペジオ指定がある場合は先頭小節に方向の`words`を追加する。`createAsciiTab`は16分音符グリッドのテキストTABを生成し、アルペジオ指定がある場合は`Arpeggio:`行を付ける。単体／シーケンスのどちらを書き出すかはControllerがページ状態に応じて決め、Coreは`MidiComposition`だけを受け取る。

## 状態の責務

- `ChordController`: コードスロット、16ステップの配置、選択／Customボイシング、アルペジオの既定値とステップ個別設定、MIDI composition、試聴状態を保持。
- `ChordView`: DOMの読み取りと描画、エラー表示、ボタン状態、単体／シーケンサーのページ表示、スマホ用の編集シート／保存ダイアログ表示のみ。
- `ChordService`: 入力の検証とコア処理の調整。
- `Core`: 決定的な音楽・MIDI処理。グローバル状態を持たない。

## JUCEへの移行

1. `core/`の入力・出力契約をC++の値型に翻訳する。
2. `ChordService`に相当するクラスで、UIパラメータからボイシングを生成する。
3. `MidiComposition`のノートをDAWのPPQに合わせて`juce::MidiMessage`へ変換する。
4. リアルタイム処理ではファイルI/O、音声合成、ランダムノイズ生成を`processBlock`内で行わない。
5. プレビューは別ポートにし、プラグインのオーディオ処理から分離する。

推奨するJUCE側の境界:

```text
PluginProcessor
  -> MandolinChordEngine     // parse / generate / compose
  -> SequenceComposer        // slots / steps -> MIDI events
  -> MidiEventMapper         // composition -> JUCE MIDI messages
  -> VoicingStore            // UI候補と選択状態

PluginEditor
  -> Parameter attachment
  -> Voicing list / fretboard view
```

## 次フェーズで追加するIF

現状はスタンドアロン・プロトタイプのため、以下のホスト連携IFは実装していない。JUCE版に移行する段階で、Web Audioやダウンロードアダプターと並べて追加する。

| IF | 責務 |
| --- | --- |
| `MidiInputPort` | DAWの入力MIDIバッファをブラウザ非依存のノートイベントへ変換する |
| `MidiOutputPort` | 生成したコードイベントをDAWの出力MIDIバッファへ変換する |
| `HostTransportPort` | ホストのテンポ、PPQ、再生位置、拍子を取得する |
| `ParameterStore` | Editorの操作とProcessorのパラメータ状態を同期する |
| `LifecyclePort` | Editor/Processorの破棄時に予約済みノートや試聴を停止する |

## 設計上の制約

- シーケンスは4/4・16分音符・1～16小節。コード進行の自動生成やスウィングは今後の課題。
- ボイシングはフレット間隔とコードトーンから探索するが、指番号・バレー・親指の使用はモデル化しない。
- ルートなしは厳密にルート音クラスを除外する。音楽的に候補がない場合はエラーを返す。
- 試聴音はKarplus-Strong風の簡易合成で、製品品質のマンドリン音源ではない。
- MIDI音源のGMプログラムは指定しない。
