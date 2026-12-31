// Interface languages. English text is the key, so a missing translation falls back to English.
export const DE = {
  // Navigation and general
  'Overview': 'Übersicht', 'Prompts': 'Prompts', 'Modules': 'Module', 'Data and sources': 'Daten und Quellen',
  'Cancel': 'Abbrechen', 'Close': 'Schließen', 'Save': 'Speichern', 'Add': 'Hinzufügen', 'Edit': 'Bearbeiten', 'Delete': 'Löschen',
  'Not recorded': 'Nicht erfasst', 'Entered by you': 'Von dir eingetragen', 'Status': 'Status', 'Notes': 'Notizen', 'Name': 'Name', 'Title': 'Titel',
  'You have unsaved changes. Close again to discard them.': 'Du hast ungespeicherte Änderungen. Schließe noch einmal, um sie zu verwerfen.',
  '{what} is not complete or not valid.': '„{what}“ ist unvollständig oder ungültig.',
  // Modules
  'Add module': 'Modul hinzufügen', 'Edit module': 'Modul bearbeiten', 'Icon': 'Symbol', 'Module': 'Modul', 'Alphabetical': 'Alphabetisch',
  'Start with your first module': 'Beginne mit deinem ersten Modul',
  'A module is a course or subject. Assignments and projects go inside it, and each of those can have its own agents.': 'Ein Modul ist ein Kurs oder Fach. Darin liegen Abgaben und Projekte, und jedes davon kann eigene Agenten haben.',
  'No assignments in this module': 'Keine Abgaben in diesem Modul',
  'Add an assignment or project to start planning it.': 'Füge eine Abgabe oder ein Projekt hinzu, um mit der Planung zu beginnen.',
  '{list}, {n} completed': '{list}, {n} abgeschlossen',
  // Assignments
  'Assignments and projects': 'Abgaben und Projekte', 'Assignment': 'Abgabe', 'Project': 'Projekt', 'Type': 'Art',
  'Add assignment': 'Abgabe hinzufügen', 'Edit assignment': 'Abgabe bearbeiten', 'Add assignment or project': 'Abgabe oder Projekt hinzufügen',
  'No assignments yet': 'Noch keine Abgaben', 'Add one with a deadline and it appears here, nearest deadline first.': 'Füge eine mit Deadline hinzu. Sie erscheint dann hier, die nächste Deadline zuerst.',
  'Sort by': 'Sortieren nach', 'Deadline': 'Deadline', 'Time (optional)': 'Uhrzeit (optional)', 'Progress': 'Fortschritt',
  'Progress in % (optional)': 'Fortschritt in % (optional)', 'Planned effort': 'Geplanter Aufwand', 'Planned effort in hours (optional)': 'Geplanter Aufwand in Stunden (optional)',
  'Actual time spent': 'Tatsächlicher Aufwand', 
  'Completed': 'Abgeschlossen', 'When you set the status': 'Zeitpunkt deiner Statusänderung', '{n} h planned': '{n} h geplant', '{n}% done': '{n} % erledigt',
  'Add a date for the deadline, or clear the time.': 'Gib ein Datum für die Deadline an oder lösche die Uhrzeit.',
  // Schedule
  'Schedule': 'Zeitplan', 'Zoom': 'Zoom', 'Week': 'Woche', 'Month': 'Monat', 'Today': 'Heute', 'Week {n}': 'KW {n}', 'Module, assignment, task': 'Modul, Abgabe, Aufgabe',
  'Activity, planned': 'Vorgang, geplant', 'Milestone': 'Meilenstein', 'Milestone (deadline or planned end), open': 'Meilenstein (Deadline oder geplantes Ende), offen',
  'Planned': 'Geplant', 'Actual': 'Ist', 'Actual work, one section per day': 'Tatsächliche Arbeit, ein Abschnitt pro Tag', 'Overdue': 'Überfällig', 'Not planned': 'Ohne Termin',
  'Worked {time} on {day}': '{time} gearbeitet am {day}', 'Expand {name}': '{name} ausklappen', 'Collapse {name}': '{name} einklappen',
  'Nothing to schedule yet': 'Noch nichts zu planen', 'Add a module first. Its assignments and projects then appear here on a timeline.': 'Füge zuerst ein Modul hinzu. Seine Abgaben und Projekte erscheinen dann hier auf einer Zeitachse.',
  'Add an assignment or project with a deadline. It then appears here on a timeline.': 'Füge eine Abgabe oder ein Projekt mit Deadline hinzu. Sie erscheinen dann hier auf einer Zeitachse.',
  'Dates more than two years from today are not drawn: {n}.': 'Termine, die mehr als zwei Jahre entfernt sind, werden nicht gezeichnet: {n}.',
  'Plan a task': 'Aufgabe planen', 'Planned start': 'Geplanter Start', 'Planned end': 'Geplantes Ende', 'Planned start (optional)': 'Geplanter Start (optional)', 'Planned end (optional)': 'Geplantes Ende (optional)',
  'Duration in days': 'Dauer in Tagen', 'With a start, this sets the end': 'Setzt mit einem Start auch das Ende', 'Duration': 'Dauer', 'With a deadline, this becomes a bar in the schedule. Without it, only the deadline is shown.': 'Ergibt mit der Deadline einen Balken im Zeitplan. Ohne Start erscheint nur die Deadline.',
  'The duration must be a whole number of days, at least 1.': 'Die Dauer muss eine ganze Zahl von Tagen sein, mindestens 1.',
  'The task is removed from the work log, the schedule and the network plan.': 'Die Aufgabe verschwindet aus Arbeitsprotokoll, Zeitplan und Netzplan.', 'Its recorded time stays on the assignment.': 'Die erfasste Zeit bleibt bei der Abgabe erhalten.',
  'Deadlines from several modules fall in the same week:': 'Deadlines aus mehreren Modulen fallen in dieselbe Woche:', 'Deadlines from {n} modules in week {week}. Show details': 'Deadlines aus {n} Modulen in KW {week}. Details anzeigen',
  'Week {n}: deadlines from {count} modules': 'KW {n}: Deadlines aus {count} Modulen', 'This is only a notice. No dates are changed.': 'Das ist nur ein Hinweis. Es werden keine Termine geändert.',
  // Memory log
  'Memory log': 'Gedächtnisprotokoll', 'Paste text': 'Text einfügen', 'Edit text': 'Text bearbeiten', 'Text': 'Text', 'No memory log yet': 'Noch kein Gedächtnisprotokoll',
  'Paste a text here, for example a memory note from Claude. It is only stored and shown.': 'Füge hier einen Text ein, zum Beispiel eine Gedächtnisnotiz von Claude. Er wird nur gespeichert und angezeigt.',
  'To replace the old text, select it all and paste the new one. An empty field removes it.': 'Zum Ersetzen den alten Text ganz markieren und den neuen einfügen. Ein leeres Feld entfernt ihn.',
  // Network plan
  'Network plan': 'Netzplan', 'No network plan yet': 'Noch kein Netzplan', 'Waits for': 'Wartet auf', 'Waits for (network plan)': 'Wartet auf (Netzplan)', 'As a table': 'Als Tabelle', 'Critical': 'Kritisch',
  'This assignment has no other tasks yet.': 'Diese Abgabe hat noch keine anderen Aufgaben.',
  'Log at least two tasks. Then open one and choose which other tasks it waits for.': 'Trage mindestens zwei Aufgaben ein. Öffne dann eine davon und wähle aus, auf welche anderen sie wartet.',
  'Open a task and choose which other tasks it waits for. The network plan then appears here.': 'Öffne eine Aufgabe und wähle aus, auf welche anderen sie wartet. Dann erscheint hier der Netzplan.',
  'Nothing can be calculated yet. The duration is missing for:': 'Noch keine Berechnung möglich. Es fehlt die Dauer bei:',
  'Shortest total duration: {days}.': 'Kürzeste Gesamtdauer: {days}.', 'Critical tasks, where any delay moves the end: {list}.': 'Kritische Aufgaben, bei denen jede Verspätung das Ende verschiebt: {list}.',
  'D: duration in days. FAZ/FEZ: earliest start/end. SAZ/SEZ: latest start/end. GP: total float. FP: free float. Day 0 is the start; every calendar day counts.': 'D: Dauer in Tagen. FAZ/FEZ: frühester Anfang/frühestes Ende. SAZ/SEZ: spätester Anfang/spätestes Ende. GP: Gesamtpuffer. FP: freier Puffer. Tag 0 ist der Start, jeder Kalendertag zählt.',
  'Calculated from your durations. Planned dates are never changed.': 'Berechnet aus deinen Dauern. Geplante Termine werden nie geändert.', 'Not linked, so not included: {list}.': 'Nicht verknüpft und deshalb nicht enthalten: {list}.',
  // Recorded time
  'Sum of your time entries': 'Summe deiner Zeiteinträge', 'Earlier total entered by hand': 'Früher von Hand eingetragen', 'Not part of the recorded time': 'Nicht in der erfassten Zeit enthalten',
  'Time entries': 'Zeiteinträge', 'Enter time': 'Zeit eintragen', 'Edit time entry': 'Zeiteintrag bearbeiten', 'Delete this time entry?': 'Diesen Zeiteintrag löschen?', 'Without a task': 'Ohne Aufgabe', 'Timer': 'Timer',
  'No time recorded yet': 'Noch keine Zeit erfasst', 'Start the timer while you work, or enter the time afterwards.': 'Starte den Timer, während du arbeitest, oder trage die Zeit später ein.',
  'Assignment or task': 'Abgabe oder Aufgabe', 'Date': 'Datum', 'Hours': 'Stunden', 'Minutes': 'Minuten', 'Note (optional)': 'Notiz (optional)',
  'The date is in the future. Only work already done can be recorded.': 'Das Datum liegt in der Zukunft. Nur bereits geleistete Arbeit kann erfasst werden.', 'Enter a duration of at least one minute.': 'Gib eine Dauer von mindestens einer Minute an.',
  'One entry covers one day, so it can have 24 hours at most.': 'Ein Eintrag gilt für einen Tag und kann höchstens 24 Stunden haben.',
  'Start timer': 'Timer starten', 'Stop timer': 'Timer stoppen', 'Start timer for {name}': 'Timer für {name} starten', 'Discard': 'Verwerfen', 'Switch': 'Wechseln', 'Switch the timer?': 'Timer wechseln?',
  'The timer for “{old}” is stopped and its time is saved. Then it starts for “{next}”.': 'Der Timer für „{old}“ wird gestoppt und seine Zeit gespeichert. Danach startet er für „{next}“.',
  '{time} recorded for “{name}”.': '{time} für „{name}“ erfasst.', 'Less than one second, so nothing was recorded.': 'Weniger als eine Sekunde, deshalb wurde nichts erfasst.',
  'Discard the running timer?': 'Laufenden Timer verwerfen?', 'The time since {when} is not recorded.': 'Die Zeit seit {when} wird nicht erfasst.', 'All assignments are completed. Reopen one or add a new one first.': 'Alle Abgaben sind abgeschlossen. Öffne eine wieder oder füge zuerst eine neue hinzu.',
  '“{name}” completed. Actual time: {time}.': '„{name}“ abgeschlossen. Tatsächliche Zeit: {time}.', 'The timer is still running and not included.': 'Der Timer läuft noch und ist nicht enthalten.',
  'Recorded time that is deleted too: {time}.': 'Erfasste Zeit, die mit gelöscht wird: {time}.', 'The running timer is discarded.': 'Der laufende Timer wird verworfen.',
  // Agents
  'Agents': 'Agenten', 'Agent': 'Agent', 'Add agent': 'Agent hinzufügen', 'Edit agent': 'Agent bearbeiten', 'Role': 'Rolle', 'Role (optional)': 'Rolle (optional)',
  'For example: writes the tests': 'Zum Beispiel: schreibt die Tests', 'No agents yet': 'Noch keine Agenten',
  'Add a master and its sub-agents, or a single agent. Each one is counted individually.': 'Füge einen Master mit seinen Sub-Agents oder einen einzelnen Agenten hinzu. Jeder wird einzeln gezählt.',
  'Completed tasks': 'Abgeschlossene Aufgaben',
  // Work log
  'Work log': 'Arbeitsprotokoll', 'Log a task': 'Aufgabe eintragen', 'Edit task': 'Aufgabe bearbeiten', 'Delete task': 'Aufgabe löschen', 'Task': 'Aufgabe',
  'Nothing logged yet': 'Noch nichts eingetragen', 'No task logged': 'Keine Aufgabe eingetragen',
  'Log a task to record what is being worked on, its result, changed files, and how much was revised or added.': 'Halte fest, woran gearbeitet wird, was herauskam, welche Dateien geändert wurden und wie viel überarbeitet oder ergänzt wurde.',
  'Result': 'Ergebnis', 'Changed files': 'Geänderte Dateien', 'One per line': 'Eine pro Zeile', 'Revisions': 'Überarbeitungen', 'Additions': 'Ergänzungen',
  'Existing content changed or replaced': 'Vorhandenes geändert oder ersetzt', 'New content, nothing replaced': 'Neues, ohne etwas zu ersetzen',
  'Existing work changed. Entered by you.': 'Vorhandenes geändert. Von dir eingetragen.', 'New work added. Entered by you.': 'Neues ergänzt. Von dir eingetragen.',
  'updated {when}': 'geändert am {when}', '{what} +1 for {title}': '{what} +1 für {title}', 'None': 'Keine Auswahl',
  '{what} must be a whole number.': '„{what}“ muss eine ganze Zahl sein.',
  // Prompts
  'Write prompt': 'Prompt schreiben', 'Prompt history': 'Prompt-Verlauf', 'No prompts yet': 'Noch keine Prompts',
  'Prompts you write for this, or import from a Claude Code session, are listed here.': 'Hier stehen Prompts, die du dafür schreibst oder aus einer Claude-Code-Sitzung importierst.',
  'Not linked': 'Nicht verknüpft', 'Imported': 'Importiert', 'Draft': 'Entwurf', 'Copied {n}×': '{n}× kopiert', 'All': 'Alle',
  'Writing and saving prompts stays on this PC and uses no AI.': 'Prompts schreiben und speichern bleibt auf diesem PC und nutzt keine KI.',
  'No prompts here': 'Keine Prompts vorhanden', 'Write a prompt step by step, link it to your work, and copy it when you are ready.': 'Schreibe einen Prompt Schritt für Schritt, verknüpfe ihn mit deiner Arbeit und kopiere ihn, wenn er fertig ist.',
  'New prompt': 'Neuer Prompt', 'Edit prompt': 'Prompt bearbeiten', 'Copy history': 'Kopierverlauf', 'View text': 'Text ansehen', 'Copied for {target}': 'Kopiert für {target}',
  '{when}. Whether it was sent is not tracked.': '{when}. Ob er gesendet wurde, wird nicht erfasst.',
  'Not copied yet. The exact text is kept here each time you copy it.': 'Noch nicht kopiert. Bei jedem Kopieren wird der genaue Text hier festgehalten.',
  'Use as new draft': 'Als neuen Entwurf verwenden', 'Copy prompt…': 'Prompt kopieren …', 'Send to Claude Code…': 'An Claude Code übergeben', 'Imported from Claude Code, {when}. Read-only.': 'Aus Claude Code importiert, {when}. Nur lesbar.',
  'So you can find it again': 'Damit du ihn wiederfindest', 'What should be true when this is finished?': 'Was soll am Ende erreicht sein?',
  'Background, existing files, course requirements': 'Hintergrund, vorhandene Dateien, Vorgaben aus dem Kurs', 'The steps, and what each should produce': 'Die Schritte und was jeweils herauskommen soll',
  'What to avoid, limits, tools to use': 'Was zu vermeiden ist, Grenzen, Werkzeuge', 'How you will check that it is done': 'Woran du erkennst, dass es fertig ist',
  'Exact prompt': 'Genauer Prompt', 'Fill in a field to see the prompt.': 'Fülle ein Feld aus, um den Prompt zu sehen.', 'Fill in at least one field first.': 'Fülle zuerst mindestens ein Feld aus.',
  'Module (optional)': 'Modul (optional)', 'Assignment (optional)': 'Abgabe (optional)', 'Agent (optional)': 'Agent (optional)',
  'Discard unsaved changes?': 'Ungespeicherte Änderungen verwerfen?', 'This prompt has changes that are not saved yet.': 'Dieser Prompt hat Änderungen, die noch nicht gespeichert sind.', 'Discard changes': 'Änderungen verwerfen', 'Prompt saved.': 'Prompt gespeichert.',
  // Handoff
  'Copy this prompt': 'Diesen Prompt kopieren', 'Copy prompt': 'Prompt kopieren', 'Copy and open Claude Code': 'Kopieren und Claude Code öffnen', 'For': 'Für', 'Exact text to be copied': 'Genauer Text, der kopiert wird',
  'Copying sends nothing. You paste the text yourself.': 'Beim Kopieren wird nichts gesendet. Du fügst den Text selbst ein.',
  'The second option also opens claude.ai/code in your browser.': 'Mit „Kopieren und Claude Code öffnen“ öffnet sich außerdem claude.ai/code im Browser.',
  'Copied. Paste it into Claude Code to send it.': 'Kopiert. Füge ihn in Claude Code ein, um ihn zu senden.', 'Copied. Paste it where you need it.': 'Kopiert. Füge ihn dort ein, wo du ihn brauchst.',
  // Direct handoff
  'Claude Code runs': 'Claude-Code-Aufträge', 'Started {when}': 'Gestartet {when}', 'ended {when}': 'beendet {when}', 'Sent {n}×': '{n}× übergeben', 'Stop': 'Stoppen', 'View prompt': 'Prompt ansehen',
  'The app closed before the result arrived. Check the folder for changes.': 'Die App wurde geschlossen, bevor das Ergebnis da war. Prüfe den Ordner auf Änderungen.',
  'Tokens: {tokens}. Cost: {cost}.': 'Tokens: {tokens}. Kosten: {cost}.', '{n} US dollars, estimated by Claude Code': '{n} US-Dollar, von Claude Code geschätzt', 'Actions denied for missing permission: {n}.': 'Wegen fehlender Erlaubnis abgelehnte Aktionen: {n}.',
  'Sign in to Claude Code first': 'Melde dich zuerst bei Claude Code an', 'Claude Code is not installed': 'Claude Code ist nicht installiert', 'Check again': 'Erneut prüfen', 'Install': 'Installieren', 'Sign in': 'Anmelden',
  'Run this in PowerShell yourself, then check again. The app does not install anything or handle your sign-in.': 'Führe das selbst in PowerShell aus und prüfe danach erneut. Die App installiert nichts und hat mit deiner Anmeldung nichts zu tun.',
  'You need a paid Claude plan or a Console account. Until then you can copy the prompt.': 'Du brauchst ein bezahltes Claude-Abo oder ein Console-Konto. Bis dahin kannst du den Prompt kopieren.',
  'Send to Claude Code?': 'An Claude Code übergeben?', 'Send and start': 'Übergeben und starten', 'Project folder': 'Projektordner', 'Choose folder': 'Ordner auswählen', 'No folder chosen': 'Kein Ordner ausgewählt', 'Allowed actions': 'Erlaubte Aktionen', 'Exact text to be sent': 'Genauer Text, der übergeben wird', 'Unknown': 'Unbekannt',
  'This starts Claude Code and uses tokens. Signed in with: {method}.': 'Das startet Claude Code und verbraucht Tokens. Angemeldet über: {method}.', 'Only choose a folder you trust: its hooks and MCP servers run without another question.': 'Wähle nur einen Ordner, dem du vertraust: Seine Hooks und MCP-Server laufen ohne weitere Rückfrage.',
  'Claude Code reads the folder and answers, but does not edit files.': 'Claude Code liest den Ordner und antwortet, bearbeitet aber keine Dateien.',
  'Claude Code can create, change and delete files in this folder without asking again. Other commands are denied unless your Claude Code settings allow them.': 'Claude Code darf in diesem Ordner ohne weitere Rückfrage Dateien anlegen, ändern und löschen. Andere Befehle werden abgelehnt, sofern deine Claude-Code-Einstellungen sie nicht erlauben.',
  'Sent. The result will appear on this prompt.': 'Übergeben. Das Ergebnis erscheint bei diesem Prompt.', 'Prompt sent to Claude Code': 'An Claude Code übergebener Prompt',
  // Session import
  'Claude Code sessions': 'Claude-Code-Sitzungen', 'Import session': 'Sitzung importieren', 'Untitled session': 'Sitzung ohne Titel', 'Refresh': 'Aktualisieren', 'Unlink': 'Trennen',
  '{prompts}. First entry {first}, last entry {last}. Imported {when}.': '{prompts}. Erster Eintrag {first}, letzter Eintrag {last}. Importiert {when}.',
  'No session linked': 'Keine Sitzung verknüpft', 'Import a session from this PC to add its prompts, token usage and changed files. The original is only read, never changed.': 'Importiere eine Sitzung von diesem PC, um Prompts, Token-Verbrauch und geänderte Dateien zu übernehmen. Das Original wird nur gelesen, nie geändert.',
  "Only files changed with Claude Code's own edit tools. Changes made through terminal commands are not listed.": 'Nur Dateien, die mit den Bearbeitungswerkzeugen von Claude Code geändert wurden. Änderungen über Terminal-Befehle fehlen.',
  'Token usage': 'Token-Verbrauch', '{a} in, {b} out': '{a} Eingabe, {b} Ausgabe', 'Import a Claude Code session to add it': 'Importiere dafür eine Claude-Code-Sitzung',
  'Imported from Claude Code. Also {n} read from cache. Sub-agent files not included.': 'Aus Claude Code importiert. Dazu {n} aus dem Cache gelesen. Ohne Sub-Agent-Dateien.', '{n} read from cache': '{n} aus dem Cache gelesen',
  'No sessions found': 'Keine Sitzungen gefunden', 'There are no Claude Code sessions stored on this PC. You can still log tasks and write prompts by hand.': 'Auf diesem PC sind keine Claude-Code-Sitzungen gespeichert. Du kannst trotzdem Aufgaben eintragen und Prompts schreiben.',
  'Import a Claude Code session': 'Claude-Code-Sitzung importieren', 'Preview': 'Vorschau', 'Session': 'Sitzung', "Sessions are read from Claude Code's folder on this PC. Nothing is uploaded.": 'Die Sitzungen werden aus dem Claude-Code-Ordner auf diesem PC gelesen. Nichts wird hochgeladen.',
  'Import this session?': 'Diese Sitzung importieren?', 'Import': 'Importieren', 'Untitled': 'Ohne Titel', 'Prompts to be saved in your data file': 'Prompts, die in deiner Datendatei gespeichert werden',
  '{lines} could not be read and will be left out.': 'Nicht lesbar und daher ausgelassen: {lines}.', 'Revisions and additions cannot be detected reliably. Enter them in the work log.': 'Überarbeitungen und Ergänzungen lassen sich nicht zuverlässig erkennen. Trage sie im Arbeitsprotokoll ein.',
  'Session imported.': 'Sitzung importiert.', 'Session refreshed.': 'Sitzung aktualisiert.', 'The original session file is no longer available. Your imported copy is unchanged.': 'Die ursprüngliche Sitzungsdatei ist nicht mehr verfügbar. Deine importierte Kopie bleibt unverändert.',
  'Unlink this session?': 'Diese Sitzung trennen?', 'Its token usage, file list and imported prompts are removed from the planner. The original session is not touched.': 'Token-Verbrauch, Dateiliste und importierte Prompts werden aus dem Planer entfernt. Die ursprüngliche Sitzung bleibt unberührt.',
  // Deleting
  'Delete “{name}”?': '„{name}“ löschen?', 'This also deletes {a} and {b} with their work logs. Prompts are kept.': 'Damit löschst du auch {a} und {b} samt Arbeitsprotokoll. Prompts bleiben erhalten.', 'This also deletes {a} and {b}. Prompts are kept.': 'Damit löschst du auch {a} und {b}. Prompts bleiben erhalten.',
  'Linked session data such as token usage is removed. Its logged tasks stay on the assignment, and prompts are kept.': 'Verknüpfte Sitzungsdaten wie der Token-Verbrauch werden entfernt. Die eingetragenen Aufgaben bleiben bei der Abgabe, Prompts bleiben erhalten.', 'The prompt and its copy history are deleted.': 'Der Prompt und sein Kopierverlauf werden gelöscht.',
  // Data page
  'Your data file': 'Deine Datendatei', 'Every change is saved right away. The previous version and one copy per day (last 14 days used) are kept in the backups folder.': 'Gespeichert wird sofort in diese Datei. Die vorige Version und eine Kopie pro Tag (die letzten 14 genutzten Tage) liegen im Ordner „backups“.',
  'Open folder': 'Ordner öffnen', 'Export': 'Exportieren', 'Restore backup': 'Backup wiederherstellen', 'Where information comes from': 'Woher die Angaben stammen', 'Information': 'Angabe', 'Source': 'Quelle', 'Details': 'Details',
  'Modules, assignments, agents, tasks': 'Module, Abgaben, Agenten, Aufgaben', 'Saved in your data file.': 'In deiner Datendatei gespeichert.', 'Revisions and additions': 'Überarbeitungen und Ergänzungen',
  'Automatic tracking is unavailable: session files do not reliably show whether a change replaced or added content.': 'Automatische Erfassung ist nicht verfügbar: Sitzungsdateien zeigen nicht zuverlässig, ob etwas ersetzt oder ergänzt wurde.',
  'Planned dates, planned effort, progress': 'Geplante Termine, geplanter Aufwand, Fortschritt', 'Never calculated or moved by the app. Empty values show as “Not recorded”.': 'Wird von der App nie geschätzt oder verschoben. Leere Werte erscheinen als „Nicht erfasst“.',
  'Recorded time': 'Erfasste Zeit', 'Timer or entered by you': 'Timer oder von dir eingetragen', 'The sum of your time entries. A running timer counts once you stop it.': 'Die Summe deiner Zeiteinträge. Ein laufender Timer zählt erst, wenn du ihn stoppst.',
  'Past prompts, token usage, changed files': 'Frühere Prompts, Token-Verbrauch, geänderte Dateien', 'Imported on request': 'Import auf Wunsch', 'Read from a Claude Code session on this PC that you pick. The file format is internal to Claude Code and may change.': 'Aus einer Claude-Code-Sitzung auf diesem PC, die du auswählst. Das Dateiformat ist intern und kann sich ändern.',
  'Sub-agent sessions': 'Sub-Agent-Sitzungen', 'Not implemented': 'Nicht umgesetzt', 'Only main sessions are imported. Add sub-agents by hand.': 'Nur Hauptsitzungen werden importiert. Trage Sub-Agents von Hand ein.',
  'Sending directly to Claude Code': 'Direkt an Claude Code senden', 'Only after you confirm': 'Nur nach deiner Bestätigung', 'Uses the Claude Code CLI on this PC. It must be installed and signed in. Copying works without it.': 'Nutzt die Claude-Code-CLI auf diesem PC. Sie muss installiert und angemeldet sein. Kopieren geht auch ohne sie.',
  'Mammut and other AI tools': 'Mammut und andere KI-Tools', 'Copy only': 'Nur kopieren', 'There is no integration.': 'Es gibt keine Anbindung.', 'Live sync, sync between devices': 'Live-Synchronisierung, Abgleich zwischen Geräten', 'Imports happen only when you ask. Data stays on this PC.': 'Importiert wird nur auf deinen Wunsch. Die Daten bleiben auf diesem PC.',
  'Exported to {file}': 'Exportiert nach {file}', 'Replace all data?': 'Alle Daten ersetzen?', 'The file you choose replaces everything in the planner. Your current data is kept in the backups folder.': 'Die gewählte Datei ersetzt alles im Planer. Deine jetzigen Daten bleiben im Ordner „backups“ erhalten.', 'Choose file': 'Datei auswählen', 'Data imported.': 'Daten importiert.',
  'There are no backups yet. The first one is made with your next change.': 'Es gibt noch keine Backups. Sobald du etwas änderst, wird das erste angelegt.', 'Restore a backup': 'Backup wiederherstellen', 'Restore': 'Wiederherstellen', 'Backup': 'Backup', 'This replaces everything in the planner. Your current data is kept in the backups folder.': 'Das ersetzt alles im Planer. Deine jetzigen Daten bleiben im Ordner „backups“ erhalten.', 'Backup restored.': 'Backup wiederhergestellt.',
  // Recovery
  'Your data could not be loaded': 'Deine Daten konnten nicht geladen werden', 'Nothing has been overwritten. Whatever you choose, the current file is kept in the backups folder.': 'Nichts wurde überschrieben. Egal, was du wählst: Die jetzige Datei bleibt im Ordner „backups“ erhalten.', 'Backup from {when}': 'Backup vom {when}',
  'Other options': 'Weitere Möglichkeiten', 'No usable backup was found': 'Kein brauchbares Backup gefunden', 'Import a file': 'Datei importieren', 'Start empty': 'Leer beginnen', 'Start with an empty planner?': 'Mit leerem Planer beginnen?', 'The file that could not be read is kept in the backups folder.': 'Die nicht lesbare Datei bleibt im Ordner „backups“ erhalten.',
};

/** Texts that reach the interface through a variable: labels from the data rules, icons and handoff targets. */
export const DE_LABELS = {
  'Claude Code is working': 'Claude Code arbeitet', Finished: 'Fertig', Failed: 'Fehlgeschlagen', Stopped: 'Gestoppt', Interrupted: 'Unterbrochen',
  'Read and plan only': 'Nur lesen und planen', 'May change files in this folder': 'Darf Dateien in diesem Ordner ändern', 'your Claude plan': 'dein Claude-Abo', 'an API key, billed by usage': 'einen API-Schlüssel, Abrechnung nach Verbrauch',
  'Claude Code has finished.': 'Claude Code ist fertig.', 'Claude Code could not finish the prompt.': 'Claude Code konnte den Auftrag nicht abschließen.', 'Claude Code was stopped.': 'Claude Code wurde gestoppt.',
  'Claude Code is already working on a prompt. Wait for it or stop it first.': 'Claude Code arbeitet schon an einem Prompt. Warte darauf oder stoppe ihn zuerst.', 'Choose a project folder first.': 'Wähle zuerst einen Projektordner aus.', 'That project folder does not exist.': 'Diesen Projektordner gibt es nicht.',
  'Choose a single project folder, not a whole drive or your user folder.': 'Wähle einen einzelnen Projektordner, kein ganzes Laufwerk und nicht deinen Benutzerordner.', 'Claude Code is not installed on this PC.': 'Claude Code ist auf diesem PC nicht installiert.', 'Claude Code ended without a readable result.': 'Claude Code wurde ohne lesbares Ergebnis beendet.',
  'Not started': 'Nicht begonnen', 'In progress': 'In Arbeit', Master: 'Master', 'Sub-agent': 'Sub-Agent', 'Single agent': 'Einzelner Agent',
  Goal: 'Ziel', Context: 'Kontext', 'Tasks and desired outcome': 'Aufgaben und gewünschtes Ergebnis', Constraints: 'Einschränkungen', 'Completion criteria': 'Abschlusskriterien',
  'Current task': 'Aktuelle Aufgabe', 'Last task': 'Letzte Aufgabe', 'Planned task': 'Geplante Aufgabe', 'another AI tool': 'ein anderes KI-Tool',
  'No deadline': 'Keine Deadline', Done: 'Erledigt', 'Overdue today': 'Heute überfällig', 'Due today': 'Heute fällig', Tomorrow: 'Morgen',
  Book: 'Buch', Programming: 'Programmieren', Mathematics: 'Mathematik', Science: 'Naturwissenschaft', Statistics: 'Statistik', Languages: 'Sprachen', Law: 'Recht', Writing: 'Schreiben', 'Social studies': 'Sozialwissenschaft', Health: 'Gesundheit', Systems: 'Systeme', 'General studies': 'Allgemein',
  'Module name': 'Modulname', 'Assignment title': 'Abgabentitel', 'Agent name': 'Agentenname', 'Step title': 'Aufgabentitel', 'Prompt title': 'Prompt-Titel', 'Actual time': 'Tatsächlicher Aufwand',
  'A planned start needs a deadline as its end.': 'Ein geplanter Start braucht eine Deadline als Ende.', 'The planned start is after the end.': 'Der geplante Start liegt nach dem Ende.', 'Add an end or a duration to the planned start.': 'Gib zum geplanten Start ein Ende oder eine Dauer an.',
  'A timer is already running. Stop it first.': 'Es läuft schon ein Timer. Stoppe ihn zuerst.', 'No timer is running.': 'Es läuft kein Timer.',
  'The clock of this PC is earlier than the start of the timer. Discard the timer and enter the time by hand.': 'Die Uhr dieses PCs liegt vor dem Start des Timers. Verwirf den Timer und trage die Zeit von Hand ein.',
  'These tasks would wait for each other in a circle. Remove one of the links.': 'Diese Aufgaben würden im Kreis aufeinander warten. Entferne eine der Verknüpfungen.',
  'This is not a Study Planner file.': 'Das ist keine Study-Planner-Datei.', 'That file is not readable JSON.': 'Diese Datei ist kein lesbares JSON.', 'That agent no longer exists.': 'Diesen Agenten gibt es nicht mehr.',
  'Saving is paused because the existing data file could not be read.': 'Speichern ist angehalten, weil die vorhandene Datendatei nicht gelesen werden konnte.', 'The prompt is empty.': 'Der Prompt ist leer.', 'Windows did not accept the copy. Please try again.': 'Windows hat das Kopieren nicht angenommen. Versuche es noch einmal.', 'This file is not in a format the importer recognises.': 'Der Import erkennt das Format dieser Datei nicht.',
};

/** Messages with changing parts, created outside the interface. The parts are translated too where known. */
const DE_PATTERNS = {
  '{n} days left': 'Noch {n} Tage', '{n} day overdue': '{n} Tag überfällig', '{n} days overdue': '{n} Tage überfällig',
  'Not saved. {e}': 'Nicht gespeichert. {e}', 'The prompt was copied, but its history entry failed. {e}': 'Der Prompt wurde kopiert, aber der Eintrag im Verlauf ist fehlgeschlagen. {e}',
  '{what} is required.': '„{what}“ fehlt noch.', '{what} is not a valid number.': '„{what}“ ist keine gültige Zahl.', 'The data file is damaged: {e}': 'Die Datendatei ist beschädigt: {e}', 'The data file could not be read: {e}': 'Die Datendatei konnte nicht gelesen werden: {e}',
  'Unsupported data version: {v}.': 'Nicht unterstützte Datenversion: {v}.', '"{name}" has an invalid memory log.': '„{name}“ hat ein ungültiges Gedächtnisprotokoll.', '"{name}" has an invalid planned date.': '„{name}“ hat ein ungültiges geplantes Datum.', '"{name}" has an invalid deadline.': '„{name}“ hat eine ungültige Deadline.',
  'This session is already linked to "{name}". Linking it twice would double-count its tokens.': 'Diese Sitzung ist schon mit „{name}“ verknüpft. Eine zweite Verknüpfung würde ihre Tokens doppelt zählen.',
};
const NOUNS = {
  agent: ['Agent', 'Agenten'], assignment: ['Abgabe', 'Abgaben'], prompt: ['Prompt', 'Prompts'], revision: ['Überarbeitung', 'Überarbeitungen'], addition: ['Ergänzung', 'Ergänzungen'],
  line: ['Zeile', 'Zeilen'], day: ['Tag', 'Tage'], 'logged task': ['eingetragene Aufgabe', 'eingetragene Aufgaben'], master: ['Master', 'Master'], 'sub-agent': ['Sub-Agent', 'Sub-Agents'], single: ['einzeln', 'einzeln'],
};

const patterns = Object.entries(DE_PATTERNS).map(([en, de]) => ({
  de, names: [...en.matchAll(/\{(\w+)\}/g)].map((x) => x[1]),
  test: new RegExp(`^${en.split(/\{\w+\}/).map((x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('([\\s\\S]+)')}$`),
}));
const fill = (text, vars) => text.replace(/\{(\w+)\}/g, (_, k) => vars[k]);

let lang = 'en';
export const language = () => lang;
export const setLanguage = (next) => { lang = next === 'de' ? 'de' : 'en'; };
export const locale = () => (lang === 'de' ? 'de-DE' : 'en-GB');

/** Translates a known interface text and fills in its {placeholders}. */
export const tr = (en, vars = {}) => fill(lang === 'de' ? DE[en] ?? DE_LABELS[en] ?? en : en, vars);

/** Translates a finished message from outside the interface. Unknown ones stay as they are. */
export function trMessage(message) {
  if (lang !== 'de') return message;
  if (Object.hasOwn(DE, message) || Object.hasOwn(DE_LABELS, message)) return tr(message);
  for (const p of patterns) {
    const m = p.test.exec(message);
    if (m) return fill(p.de, Object.fromEntries(p.names.map((n, i) => [n, trMessage(m[i + 1])])));
  }
  return message;
}

export function plural(n, one, many = `${one}s`) {
  const [a, b] = lang === 'de' ? NOUNS[one] : [one, many];
  return `${n} ${n === 1 ? a : b}`;
}
