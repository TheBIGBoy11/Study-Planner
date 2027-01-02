# Study Planner

A desktop app for organising modules, assignments, agents and prompts. Planning and writing prompts work offline and use no AI. Claude Code is only started when you confirm a handoff.

## Start

Double-click `Start Study Planner.cmd`, or run `npm start`. Node.js is required.
If the `node_modules` folder is missing, the first start downloads Electron, which needs internet.

## What it does

- **Overview:** assignments and projects with the nearest deadline first (overdue, then upcoming, undated, completed), and modules in alphabetical order.
- **Module → Assignment/Project → Agent:** a page for each level. An assignment can be of type Assignment, Project, Hardware or Operating systems. Masters, sub-agents and single agents are counted individually.
- **Work log:** tasks with status, result and changed files. *Revisions* (existing work changed) and *additions* (new work) are counted separately, and one task can have both.
- **Timetable:** classes with weekday, free start and end time, module, room, teacher and color. The same week repeats. Overlaps are only reported, and the weekend can be shown or hidden.
- **Schedule:** a Gantt chart with module → assignment/project → task, see below.
- **Time tracking:** a timer and manual entries, summed per task, assignment and module.
- **Hardware and operating system:** two free notes per assignment for what a project needs, right below its key facts.
- **Memory log:** a free text per assignment, below the work log. Paste a note there and replace it whenever you like. The app only stores and shows it.
- **GitHub and Git:** see your repositories, link one to an assignment, and commit, upload and get changes from there, see below.
- **Prompt builder:** write, save and link prompts, with a live view of the exact text.
- **Send to Claude Code:** shows the exact prompt, asks for a project folder and what Claude Code may do, and starts it only after you confirm. The result, tokens and estimated cost (if reported) are kept with the prompt. One run at a time, and you can stop it.
- **Copy:** shows the exact prompt, then copies it when you confirm. For Claude Code it can also open claude.ai/code. The app keeps a history of copied texts, but does not know whether you sent them.
- **Claude Code import:** you pick a session stored on this PC, preview it, and link it to an agent.

- **German and English:** switch at the top right. The app remembers your choice and starts in the language of your PC (German or English). A prompt keeps the heading language it was started in.

## Schedule and time tracking

- **Tasks** are the same ones as in the work log. Give them a planned start and an end or a duration, with *Plan a task* or in the task itself. Click a task to edit or delete it.
- **Assignments** show their deadline as a milestone. With a planned start they also get a bar.
- **Bars:** the outlined bar is the plan. The thin solid bar below it is recorded work, one section per day, also outside the plan. A section shows that you worked that day. Hover over it for the duration.
- **Terms:** *activity* (Vorgang) and *milestone* (Meilenstein) follow the vocabulary of DIN 69900 and DIN 69901-5. The app does not claim conformity with either standard, and the colours are its own.
- **Zoom** by week or month. *Today* brings you back to the today line. Overdue work is red.
- **Collision notice:** a week (Monday to Sunday) is marked when open deadlines from two or more modules fall into it. Click it for the list. No dates are ever moved.
- **Timer:** only one can run. The app stores when it started, so it keeps counting through a reload, a restart or while the app is closed. If you forgot to stop it, stop it and correct the entry, or discard it. A timer that runs past midnight is saved as one entry per day.
- **Totals** come only from time entries, and each entry counts once per level. A running timer counts after you stop it. Without entries you see "Not recorded".
- Deleting a task keeps its recorded time on the assignment. Deleting an assignment or module deletes its time too, and the app says how much.
- The former "Actual hours" field was replaced by time entries. A value saved there earlier is still shown separately, but not added to the total.

### Network plan

Each assignment page has a network plan (critical path method):

- In a task, enter a duration and tick the tasks it waits for. Only tasks of the same assignment can be linked, and circles are refused.
- The plan shows earliest and latest start and end (FAZ, FEZ, SAZ, SEZ), total and free float (GP, FP), and the critical path in red. Day 0 is the start, and every calendar day counts, weekends included.
- If a task has a planned start and end, its duration comes from those. If any linked task has no duration, the app names it and calculates nothing.
- Tasks without links are left out and listed below the plan. Recorded time and planned dates do not influence each other here, and no dates are moved.
- All links mean "starts after the other one has ended". Other link types, lags and working-day calendars are not included.

Not included: drag and drop, and forecasts.

## GitHub and Git

Git must be installed and signed in to GitHub. If it is not signed in yet, run this in PowerShell:

```powershell
git credential-manager github login
```

- **GitHub page:** lists the repositories your account can open, private ones included. A repository page shows its commits (older ones on request), the files at the top level and the README. This only reads from GitHub.
- **Commit page:** open any commit to see which files it changed and how, all files at that time, and the README at that time.
- **Add to module:** open the list next to a repository and click a module. This creates a linked project there, which you can rename or complete later.
- **Linking:** link a repository on its page or on an assignment. Then copy it to this PC, or choose the folder if you already have it. A Git folder without GitHub works too, but can only commit.
- **Commit** saves the files you tick on this PC. **Upload** first shows the target, whether it is public, and the commits, and starts after you confirm.
- **Get changes** takes over new commits from GitHub. If your PC and GitHub both have new commits, the app stops and changes nothing. Combine them in a Git program.
- The numbers for *to get* are from the last contact with GitHub. *Check GitHub* updates them.
- **Sign-in:** the app asks Git for the sign-in stored on this PC each time it reads from GitHub. It never saves or shows it.
- Hooks set up in a repository run as they do with Git itself. Only link folders you trust.
- Not included: creating repositories, switching branches, merging, solving conflicts, issues and pull requests.

## Direct handoff: setup and limits

Install the Claude Code CLI and sign in once, in PowerShell:

```powershell
irm https://claude.ai/install.ps1 | iex
```

```powershell
& "$env:USERPROFILE\.local\bin\claude.exe" auth login
```

The full path works even if the installer did not add `claude` to your PATH.

The app then runs `claude -p` in the folder you chose, with the prompt as input.

- **Read and plan only** (default) uses the `plan` permission mode. **May change files** uses `acceptEdits`. The app offers no mode that skips all permission checks.
- Claude Code cannot ask questions during such a run. Actions that need more permission are denied.
- Claude Code shows no trust question in this mode: hooks and MCP servers of the chosen folder run right away. Only use folders you trust.
- Files changed before a stop or failure stay changed.
- Tokens of a run are shown on the prompt, not added to an agent. To count them for an agent, import the session.

## Where information comes from

| Information | Source |
|---|---|
| Modules, assignments, agents, tasks, planned dates, revisions, additions, planned effort, progress | Entered by you |
| Actual time | Timer or entered by you |
| Past prompts, token usage, changed files | Imported from a session you pick |
| Repositories, their commits, files and README | Read from GitHub when you open the page |
| Branch, changed files, commits of a linked folder | Read from Git on this PC |
| Anything missing | Shown as "Not recorded", never estimated |

Limits of the import:

- Claude Code's session format is internal and undocumented, so an update to Claude Code can break the import.
- Only files changed with its edit tools are listed, not changes made through terminal commands.
- Sub-agent session files are not read, so their tokens are not included.
- "In" tokens are uncached input plus cache writes. Cache reads are shown separately.

## Not implemented

Mammut integration, continuing a Claude Code conversation from the app, live sync, sync between devices, and automatic revision/addition tracking.

## Your data

Everything is in `%USERPROFILE%\StudyPlanner\planner.json`, outside the app folder. It is plain text and not encrypted, and it includes the text of imported prompts.

Every change is saved right away. The `backups` folder next to it holds the version before the last save, one copy for each of the last 14 days you used the app, and any file you replaced through import or restore. If the data file is damaged, the app says so, does not overwrite it, and offers the backups.

## Tests

- `npm test` checks sorting, counting, storage, import, deadline collisions, the timer, time totals, the network plan, and Git and GitHub against throwaway repositories.
- `npm run test:app` clicks through the real app window using temporary data.

## Code

- `src/core`: data rules, dates, timer and collisions (`time.js`), the network plan (`network.js`), storage, session import, the Claude Code handoff, Git (`git.js`) and GitHub (`github.js`)
- `src/main.js`, `src/preload.cjs`: the desktop window and the only actions the interface may request
- `src/ui`: the interface, with the chart in `gantt.js` and the GitHub pages in `github.js`; its translations are in `i18n.js`
