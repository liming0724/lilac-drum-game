# Lilac Beats 爵士鼓工作室

繁體中文、純靜態的九件式虛擬爵士鼓。首頁可直接自由演奏，也可以跟著 YouTube MV 打鼓，或玩 16 小節的練習挑戰。

Fan-made 非官方作品。歌曲由 YouTube 的可見播放器播放，本站不儲存或擷取音訊、歌詞、藝人照片或專輯圖。鼓組和播放器待機圖為本專案製作的渲染圖。合成鼓聲與節拍器都由本專案的程式生成，沒有使用第三方錄音或鼓聲取樣。

## 第一次演奏

1. 點一下鼓面試音。用鍵盤演奏時，可以在右上角切換鍵位顯示。
2. 點「播放 MV」。若瀏覽器不允許自動播放，再按一次 YouTube 播放器內的播放鍵。歌曲音量由播放器或裝置控制。「混音」可以調整鼓組音量、空間殘響和判定延遲。
3. 聽到穩定鼓點後，在連續的四分拍上按 **A** 或「點拍測速」至少四次。第一次測速前，〈LILAC〉預設使用玩家提供的 115 BPM。
4. 下個小節第一拍按 **B** 或「對齊第一拍」。遇到 MV 對白、速度變化或跳轉時可以重新對拍。指示燈會按設定速度移動，節拍器開關控制額外的提示音。
5. 可以一路自由演奏，或在已經播放的 MV 上開始挑戰。想單純練鼓時關閉播放器，直接開始挑戰即可。若鍵盤焦點留在 YouTube 播放器，點一下鼓面回到演奏區。

| 按鍵 | 樂器 |
| --- | --- |
| Q | 碎音鈸 Crash |
| W | 高音通鼓 |
| E | 效果鈸 Splash |
| R | 中音通鼓 |
| T | 節奏鈸 Ride |
| S、D | 開踩鈸、閉踩鈸 |
| F | 小鼓 |
| J 或空白鍵 | 大鼓 |
| K | 落地鼓 |

- 鼓面和踏板可以直接點擊，支援多指同時敲擊。踩鈸外緣是開鈸，內側是閉鈸，閉鈸會截斷前一次開鈸的尾音。小鼓外圈、節奏鈸中心另有鼓框和鈸帽聲。
- 鍵盤按住 Shift 加重，Alt 輕敲。觸控依敲擊位置和裝置提供的壓力調整。
- 使用有線耳機或內建喇叭有助降低延遲。若常出現「偏晚」，可在混音設定中向右調判定延遲。

## 練習挑戰

三份四拍練習都可以套用到不同速度，不包含原曲的逐音鼓譜。等紅圈縮到白圈時敲對應的鼓。挑戰中按 P、Esc 或畫面暫停鍵可休息。

| 難度 | 音符 | 練習內容 |
| --- | ---: | --- |
| 入門 | 64 | 第 1、3 拍大鼓，第 2、4 拍小鼓 |
| 律動 | 128 | 加入八分音符踩鈸，每四小節加入過門 |
| 進階 | 188 | 兩手同拍、切分大鼓、鈸與通鼓過門 |

完美得 100 點，良好 65 點，漏接 0 點，多敲扣 25 點。總分換算成 0 到 100 萬。不同難度與速度的最高分存在本機瀏覽器。結算後可分享或複製成績。

單獨挑戰以本機時鐘計時，會自動給四拍預備和節拍提示。跟 MV 挑戰使用 IFrame API 回報的播放時間。緩衝時停止推進判定，偵測到大幅跳轉時取消本輪，避免影響紀錄。MV 前奏長度、第一拍和速度變化沒有預先寫死。廣告、裝置延遲和播放器更新頻率仍可能影響同步。

## 歌單與資料來源

內建可直接要求播放的是 **IU〈LILAC〉**。其 [YouTube 網址](https://www.youtube.com/watch?v=v7bnOxV4jAc) 和 115 BPM 都由委託者提供。製作環境無法連上外網，這些資料及嵌入權限未在製作時獨立查證。頁面會在連網時嘗試比對資料。「選歌」頂部顯示目前影片的來源與核對狀態。

下列六個項目為即時查找入口。沒有預填猜測的影片 ID、BPM 或起拍秒數。連結是查找起點，未保證可用或可嵌入。

| 歌手 | 查找曲名與參考頁 |
| --- | --- |
| IU | [Blueming](https://en.wikipedia.org/wiki/Blueming) |
| IU | [Celebrity](https://en.wikipedia.org/wiki/Celebrity_(IU_song)) |
| IU | [Love wins all](https://en.wikipedia.org/wiki/Love_Wins_All) |
| IU | [Eight](https://en.wikipedia.org/wiki/Eight_(song)) |
| BTS | [Dynamite](https://en.wikipedia.org/wiki/Dynamite_(BTS_song)) |
| BLACKPINK | [How You Like That](https://en.wikipedia.org/wiki/How_You_Like_That) |

網站使用以下公開資料服務。

- [英文維基百科 API](https://en.wikipedia.org/w/api.php) 查詢歌曲條目的外部影片連結與明示的 BPM。若沒有影片連結，再依條目識別碼查 [Wikidata 的 YouTube video ID 欄位](https://www.wikidata.org/wiki/Property:P1651)。若沒有唯一可用的速度，保留練習速度並提示點拍。
- [YouTube oEmbed](https://www.youtube.com/oembed?format=json&url=https%3A%2F%2Fwww.youtube.com%2Fwatch%3Fv%3Dv7bnOxV4jAc) 提供標題、發布者等中繼資料。若瀏覽器擋下請求，改向 [Noembed](https://noembed.com/) 查詢同一影片網址。不使用回傳的 HTML、縮圖或音軌。
- 候選曲目須通過歌名、歌手、MV 標記及預期頻道顯示名稱篩選，排除預告與翻唱等。這只能過濾候選結果，無法保證頻道已認證或影片獲准在當地嵌入。若未通過，不切換歌曲。也可貼入其他官方 YouTube MV 網址，這類自選網址由玩家確認發布來源。
- [YouTube IFrame Player API](https://developers.google.com/youtube/iframe_api_reference) 用於可見的播放畫面、播放狀態和時間。若發布者禁止嵌入，可點歌曲旁的外連鍵到 YouTube 觀看。

## GitHub Pages 和 iPhone

將網站入口與相對路徑放在同一發佈目錄。無需建置、後端或套件管理器。YouTube 需要可用的 HTTPS 來源和網路。不要移除來源資訊或強制使用 no-referrer。直接從本機檔案開啟時，YouTube 可能回報錯誤 153。

iPhone 用 Safari 開啟部署後的網址，點「分享」→「加入主畫面」。如果有「作為網頁 App 開啟」，請保留勾選。從圖示重新開啟會使用獨立視窗，系統狀態列與安全區由 iOS 控制。網站沒有離線下載或快取歌曲的功能。

| 檔案 | 用途 |
| --- | --- |
| `index.html`、`style.css` | 介面、分層鼓組、敲擊動態和行動版配置 |
| `game.js` | 輸入、對拍、控制器、挑戰、紀錄與分享 |
| `rhythm.js` | 鼓件座標、判定區、點拍測速與三份練習 |
| `sound.js` | 原創音色合成、音訊路由和預先產生音色的背景 Worker |
| `songs.js` | 曲目查詢、資料篩選、YouTube IFrame API |
| `studio/` | 鼓組圖層、待機圖、背景和 180／192／512 像素 App 圖示 |
| `manifest.webmanifest` | PWA 名稱、啟動網址和顯示模式 |
| `tests/sanity.cjs`、`tests/gameplay.cjs` | 本機測試，不用部署 |

## 測試

在本目錄用 Node.js 18 以上執行。模擬測試不需要連網。

```sh
node --check game.js
node --check rhythm.js
node --check sound.js
node --check songs.js
node tests/sanity.cjs
node tests/gameplay.cjs
```

第二個測試使用模擬 DOM、音訊時鐘、歌曲查詢回應和 YouTube 播放器。真實影片的可播性、瀏覽器畫面、實際鼓聲聽感和 iPhone 主畫面需要在支援這些功能的裝置確認。
