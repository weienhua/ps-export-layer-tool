param([int]$Enable = 1)
Add-Type @"
using System;
using System.Runtime.InteropServices;
public class Win32TopMost {
  [DllImport("user32.dll")]
  public static extern bool SetWindowPos(IntPtr hWnd, IntPtr hWndInsertAfter, int X, int Y, int cx, int cy, uint uFlags);
}
"@
$insertAfter = if ($Enable -eq 1) { [IntPtr](-1) } else { [IntPtr](-2) }
$flags = 0x0003
$count = 0
Get-Process msedge,chrome -ErrorAction SilentlyContinue | ForEach-Object {
  try {
    if ($_.MainWindowHandle -ne 0 -and $_.MainWindowTitle -like "*PhotoCraft*") {
      [Win32TopMost]::SetWindowPos($_.MainWindowHandle, $insertAfter, 0, 0, 0, 0, $flags) | Out-Null
      $count++
    }
  } catch {}
}
Write-Output $count
