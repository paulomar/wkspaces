# Move to the store version

For browsers where OpenWorkspaces was installed by hand ("Load unpacked"). Afterwards the browser
updates the extension by itself. Do one browser at a time, and finish it before the next.

**Removing the unpacked version deletes what it stored in that browser.** Workspaces come back from
Google Drive or from the exported file; settings of this browser and its local backups do not.

1. Open the extension's **Settings**. If Google Drive is connected, click **Sync now** and wait for it
   to finish without an error.
2. Under **Export and import**, click **Export** and keep the file, even if you use Google Drive.
3. Open `chrome://extensions` (`edge://extensions`, `brave://extensions`) and **Remove**
   OpenWorkspaces. Your windows and tabs stay open.
4. Open the store link and install it. In Edge, first allow **extensions from other stores** when asked.
5. In the new **Settings**, connect Google Drive. If you are asked how to combine, choose **Keep
   the Drive data**. Without Google Drive, use **Import file** with the file from step 2.
6. Check that all workspaces are listed. If one is missing, select **Merge
   with my workspaces** and use **Import file**.
7. Windows that were already open can be detached from their workspace (the launcher does not show
   `Current`). Close them and open the workspaces from the launcher.

The folder with the unpacked version can be deleted at the end.
