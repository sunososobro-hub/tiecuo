# 本機巡邏員

在你自己的電腦定時看 GitHub：開著的單和 PR、deploy 紅燈、meshmoor 新 commit、認領超過 15 分鐘沒進度、重複標題。
只讀不寫。狀態變了才跳桌面通知，並寫進 `%USERPROFILE%\.tin-patrol\patrol.log`。

燈號：🔴 deploy 失敗或讀不到 GitHub；🟡 認領沒進度、標題重複、有 `needs-owner`、有別人的 PR；🟢 其他。

## 安裝（Windows，PowerShell）

1. 裝 Python 和下載程式（裝完重開 PowerShell）：
```powershell
winget install Python.Python.3.12
winget install Git.Git
git clone https://github.com/sunososobro-hub/tin-apocalypse.git $env:USERPROFILE\tin-apocalypse
```
2. 做唯讀 token：GitHub → Settings → Developer settings → Fine-grained tokens → Generate。
   Repository 只選 `tin-apocalypse`、`meshmoor`；權限只開 **Actions、Contents、Issues、Pull requests = Read-only**。
3. 存成環境變數（不要寫進任何檔案）。下面會開視窗，按「使用者變數 → 新增」，名稱 `PATROL_GITHUB_TOKEN`，值貼 token：
```powershell
rundll32 sysdm.cpl,EditEnvironmentVariables
```
4. 登出再登入一次，然後試跑：
```powershell
python $env:USERPROFILE\tin-apocalypse\tools\patrol\patrol.py
```
5. 排程，每 15 分鐘：
```powershell
$py = (Get-Command python).Source -replace 'python\.exe$','pythonw.exe'
$action = New-ScheduledTaskAction -Execute $py -Argument "`"$env:USERPROFILE\tin-apocalypse\tools\patrol\patrol.py`""
$trigger = New-ScheduledTaskTrigger -Once -At (Get-Date) -RepetitionInterval (New-TimeSpan -Minutes 15)
Register-ScheduledTask -TaskName TinPatrol -Action $action -Trigger $trigger
```
停掉：`Unregister-ScheduledTask -TaskName TinPatrol -Confirm:$false`

## Ollama（可不裝）

`ollama pull qwen3:8b` 後，Ollama 開著就用它把結果寫成三行繁中；沒開、或它改了數字，就直接用規則結果。

## 測試

```powershell
python -m unittest discover -s $env:USERPROFILE\tin-apocalypse\tools\patrol
```
