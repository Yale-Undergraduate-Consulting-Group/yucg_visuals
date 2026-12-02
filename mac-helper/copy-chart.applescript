-- YUCG Chart Clipboard
-- Runs whenever ~/Downloads changes (launchd WatchPaths). For each "YUCG-COPY-….pptx" saved by the studio's
-- "Copy Editable Chart" button, it has PowerPoint copy the chart onto the clipboard as a native, editable chart,
-- then deletes the file. You then press Cmd+V in your slide.

on run
	set downloadsDir to POSIX path of (path to downloads folder)
	-- PowerPoint is sandboxed and cannot open files in Downloads without a dialog; its own folder works silently.
	set workDir to (POSIX path of (path to home folder)) & "Library/Containers/com.microsoft.Powerpoint/Data/tmp/"
	set lockFile to "/tmp/yucg-chart-clipboard.lock"

	-- one run at a time (a download can trigger several change events)
	try
		do shell script "mkdir " & quoted form of lockFile
	on error
		return
	end try

	try
		set found to do shell script "cd " & quoted form of downloadsDir & " && ls -t | grep -E '^YUCG-COPY.*\\.pptx$' || true"
		repeat with fileName in paragraphs of found
			if fileName as text is not "" then my copyChart(downloadsDir & fileName, workDir)
		end repeat
	on error errText number errNum
		do shell script "echo " & quoted form of ((current date) as text & "  error " & errNum & ": " & errText) & " >> /tmp/yucg-chart-clipboard.log"
		display notification "Couldn't copy the chart: " & errText with title "YUCG Chart"
	end try
	do shell script "rmdir " & quoted form of lockFile
end run

on copyChart(sourcePath, workDir)
	set stamp to do shell script "date +%s%N | cut -c1-13"
	set chartName to "yucg-copy-" & stamp & ".pptx"
	set chartPath to workDir & chartName
	do shell script "mkdir -p " & quoted form of workDir & " && mv " & quoted form of sourcePath & " " & quoted form of chartPath

	tell application "Microsoft PowerPoint"
		with timeout of 60 seconds
			open (POSIX file chartPath)
		end timeout
		set source to missing value
		repeat 120 times -- PowerPoint can take a while to open a file when it is busy: wait up to a minute
			try
				set source to presentation chartName
				set probe to name of source -- fails until the file has finished opening
				exit repeat
			on error
				set source to missing value
				delay 0.5
			end try
		end repeat
		if source is missing value then
			display notification "PowerPoint didn't open the chart. If it is showing a message, answer it and click Copy Editable Chart again." with title "YUCG Chart"
			return
		end if
		copy shape (shape 1 of slide 1 of source) -- the studio's file holds exactly one shape: the chart
		delay 0.5
		close source saving no
		-- wait until PowerPoint has really let go of the file before deleting it (deleting too early leaves a
		-- windowless "ghost" presentation behind)
		repeat 40 times
			set stillOpen to false
			repeat with i from 1 to count of presentations
				try
					if name of presentation i is chartName then set stillOpen to true
				end try
			end repeat
			if not stillOpen then exit repeat
			delay 0.25
		end repeat
	end tell

	delay 1
	do shell script "rm -f " & quoted form of chartPath
	display notification "Editable chart copied. Press ⌘V in your slide." with title "YUCG Chart"
end copyChart
