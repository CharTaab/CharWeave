# CharWeave

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="brand/github/readme-header-dark.png">
  <img alt="CharWeave — Project and issue tracking on your own server" src="brand/github/readme-header-light.png">
</picture>

**Built by [CharTaab](https://chartaab.ir).**

CharWeave is a self-hosted workspace for tracking project work. Give each project a private board, define stages such as Planning and Review, and move issues from To do to Done. Board and list views show the same issues. Your installation keeps its accounts and data in PostgreSQL on the host you manage.

![CharWeave board with sample work in Planning, In progress, and Done](docs/images/board.png)

CharWeave is in active development. The current build supports private projects, issue tracking, sprints, project automation, local user administration, and single-host deployment. See the [implementation status](docs/implementation-status.md) for the remaining release scope.

## Get started locally

You need Git, Docker Engine or Docker Desktop, and Docker Compose 2.24.4 or later. Start Docker and confirm that `docker compose version` runs. The host needs internet access to download the pinned images and dependencies. Docker builds the frontend and backend and starts PostgreSQL as part of the stack.

1. Clone the CharWeave repository.

   ```sh
   git clone https://github.com/parsahaqiqat/CharWeave.git
   cd CharWeave
   ```

2. Build the images and start the services.

   ```sh
   docker compose up --build -d --wait
   docker compose ps
   ```

   The gateway, API, worker, and database should show as healthy. Bootstrap and migration run automatically and exit when complete. To build images separately, run `docker compose build` before `docker compose up -d --wait`.

   If port 8080 is occupied, set `CHARWEAVE_PORT=18090` in a local `.env` file or choose another free port. Run the startup command again and use the matching address below.

3. Create the first administrator once for this installation. Replace the example email.

   ```sh
   docker compose exec api charweave admin create --username admin --email admin@example.org
   ```

   Enter and confirm a unique password of at least 12 characters at the hidden prompts.

4. Open [http://localhost:8080](http://localhost:8080), or the port you chose, and sign in. The local profile is reachable on this machine. Use the HTTPS server profile below to share the installation with other people.

## Your first project

1. Choose **New workspace**. Give the workspace a name and a slug.
2. Choose **Create project** and set a project name and key. A key such as `OPS` makes issue IDs easy to share, for example `OPS-1`.
3. In **Board**, use **Add column** to create a stage such as Planning or Review, or use the pencil next to a column to rename it. Choose a status category when adding a column.
4. Choose **New issue** to record work. Set the issue type, priority, assignee, due date, and status as needed. Drag a card to another stage or open it and use its status control.
5. Open an issue to read its comments. Contributors and administrators can post comments and assign issues to active contributors or administrators in the project.
6. Switch to **List** for a table view. Use search, filters, and sorting to find issues in the current project. Use **Assigned to me** to show your issues on the board or list.

Select the priority label on a board card to change it directly. You can also set priority when creating or editing an issue, apply it to a selection with **Bulk issue update**, or set it through MCP. [MCP guide](docs/mcp.md)

Open an issue to add **Subtasks**, create **Checklists**, or upload **Attachments**. Subtasks are issues with their own status, priority, and assignee. Attachments accept PNG, JPEG, or UTF-8 text files up to 1 MiB. Uploads are unscanned and open as downloads. Each issue can hold 20 files, and each workspace has a 64 MiB total limit. PostgreSQL stores the files with their issue data, so the existing backup procedure includes them.

Use **Sprints** to plan a time-boxed set of issues. Set a goal and dates, select the sprint from each issue, then start the sprint. Open a sprint to filter the board or list to its issues. Completing a sprint keeps completed issues in the sprint and returns unfinished issues to the backlog. The history records the scope at start and close.

Use **Automation** to create a rule that changes priority or status when an issue is created or moved. Optional conditions match the issue type and current status. Review recent runs in the same panel. Each rule uses its owner's current project access. Changes made by a rule do not trigger another rule.

Use **Calendar** to see issues by due date and open them from the month view. On a narrow screen, the calendar groups issues in an agenda by date. Change a due date from the issue editor.

Use **Gantt** to see scheduled issues on a monthly timeline. Set a start date and a due date when creating or editing an issue; a single date appears as a one-day bar. Select an issue to open it, use the month controls to move through the timeline, and scroll horizontally to see the whole month. Issues without dates appear under **Unscheduled**. The timeline shows the issues currently loaded; use **Load more issues** to include additional pages.

Use **Saved views → Save current view** to reopen a board, list, calendar, Gantt, or archive with its filters and sort. The list and archive can also be grouped by status, priority, or assignee. Everyone with project access can save personal views. Project administrators and custom roles with **Manage shared project views** can also save and edit views for the whole project. Pin any visible view to put it at the top of your list. A saved **Assigned to me** filter follows the person opening it.

Use **Export CSV** to download up to 1,000 issues that match the current view and filters, including issues beyond the first page. Project administrators and custom roles with **Export project issues to CSV** can export. Use narrower filters if the export reaches the limit.

Use **Import CSV** on the board or list to preview and import up to 100 issues from a UTF-8 file up to 24,000 bytes. Include `External ID` and `Title` headers. An exported `Key` also works as the external ID. Optional columns are `Description`, `Type`, `Status`, `Priority`, `Start date`, and `Due date` in YYYY-MM-DD format. Status accepts a board column name or ID. The preview identifies unsupported columns and blocked rows. Confirmation creates only the ready rows you previewed. Reusing an external ID from the same project and account skips identical rows and flags changed values. Import requires both issue editing and **Import project issues from CSV** permission.

Project administrators can create an issue visible only to themselves, then use **Issue access** to share it with selected active project members. They can also restrict an existing issue. Confirm with your current password and keep yourself on the list. Subtasks inherit the parent restriction, and duplicates preserve access. A project role, installation administrator status, assignment, or mention alone does not grant access to restricted work. Copies already downloaded retain their original contents.

Use **Account menu → Notifications** for assignments, `@username` mentions, sprint changes, and due-date reminders. You can mark items as read or choose which events to receive. Due reminders cover the current or following UTC day. The inbox displays issue details only while you can still read the issue.

Use **Sprints → Agile reports** for issue-count sprint summaries, burnup and burndown data, velocity, cumulative flow, and median cycle time. Project administrators, contributors, and custom roles with **Read agile reports** can open reports. Daily points use UTC and are available from the migration that introduced tracking. Sprint history snapshots remain available for earlier sprints. All counts reflect the issues you can read. A sprint transition applies to the sprint as a whole, including restricted work. Its history and reports filter issue details and counts for each reader.

Open an issue to see **Issue activity**, or use **Duplicate issue** to create a new issue with the same core fields. If your role can change checklists, the copy includes checklist items with their completion cleared. The copy starts with its own key, in To do, without an assignee, sprint, subtasks, attachments, or comments. Issue creation rules can update its status or priority.

Use **Archive issue** to take an issue out of the board, list, and calendar. The archived issue stays available in **Archive**, where editors can restore it. Archive subtasks before their parent, and remove an issue from any open sprint before archiving it.

Use **Select issues** on the board, list, or archive to review up to 50 issues at once. Editors can change status, priority, or assignee, archive issues, or restore them from **Archive**. Preview shows which issues can change and why any are blocked. Confirm applies only the ready issues, and CharWeave checks permissions and issue versions again before saving.

### Add people and grant access

In **Administration → Accounts → New account**, create a local account and set a temporary password. Enable sign-in immediately or activate the account later from its account page. The user must change the temporary password before accessing work.

Add the person through **Workspace members**. Open **Teams** to create a team, add workspace members, or designate a lead. Assigning a new lead makes the previous lead a member.

Open the project’s **Access** dialog to grant one of these roles. Team membership does not grant project access.

| Project role  | What the person can do                                                       |
| ------------- | ---------------------------------------------------------------------------- |
| Viewer        | Read the project, its issues, and its board and list.                        |
| Contributor   | Read the project and create, edit, and move issues.                          |
| Administrator | Do contributor work, manage project access, and add or rename board columns. |

Project administrators can create and assign **Custom roles** from **Access**. A custom role can read the project and gains only the actions selected for it, such as changing checklists, uploading files, planning sprint scope, or managing automation. Changing the role updates existing grants. The built-in Administrator role controls membership, custom roles, and board columns.

Each project requires its own grant. Installation administrators see a project when they have a project grant. Deactivating an account blocks sign-in and revokes its sessions. Reactivation restores the grants still assigned to the account. Assign another active project administrator before deactivating the sole administrator of a project. Account and access changes are recorded in the administration audit log.

## Connect a model client

Use **Account menu → MCP connections** to grant selected actions on a project. The [MCP connection guide](docs/mcp.md) covers Docker deployment, client settings, permission choices, and the base prompt.

## Deploy on a server

Install Git and Docker with Docker Compose 2.24.4 or later on the server. Point a DNS hostname, such as `work.example.org`, at the server's public IP address. Allow inbound TCP ports 80 and 443 in the firewall and any cloud provider firewall. Caddy uses these ports to obtain and renew the HTTPS certificate.

Clone the repository on the server and create its configuration:

```sh
git clone https://github.com/parsahaqiqat/CharWeave.git
cd CharWeave
cp .env.server.example .env
```

Edit `.env` and replace `work.example.org` with your hostname only, without `https://`, a port, or a path. Save the file, then start CharWeave and create the first administrator. Replace the example email with your own.

```sh
docker compose up --build -d --wait
docker compose exec api charweave admin create --username admin --email admin@example.org
```

Enter and confirm a unique password of at least 12 characters at the hidden prompts. Open `https://work.example.org` using your own hostname and sign in. The first build may take several minutes. The saved `.env` selects the HTTPS profile for future Compose commands, including after reconnecting to the server.

An authenticator is optional for every account, including administrators. To enable it, choose **Account menu → Set up two-factor authentication** and save the one-time recovery codes offline. Once enabled, sign-in requires an authenticator or recovery code. To turn it off, use the account menu and confirm your password and a code.

Only the gateway publishes host ports. PostgreSQL runs inside Compose on a private Docker network. Keep the original project name, configuration, and named volumes across restarts and upgrades.

### Operate and troubleshoot

Run these commands from the installation directory. The server configuration in `.env` selects both Compose files automatically. If you configured the server using shell variables instead, include `-f compose.yaml -f compose.server.yaml` and set `CHARWEAVE_DOMAIN` for each session.

| Situation                              | Where to look                                                                                                                                                                                 |
| -------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The browser cannot reach CharWeave     | Check the URL and port. Run `docker compose ps -a` and inspect the gateway logs.                                                                                                              |
| Services fail on startup               | Run `docker compose logs --tail=100 bootstrap db migrate api worker gateway`. Bootstrap and migration normally exit after a successful run.                                                   |
| Check the database from the host       | Run `docker compose exec api charweave doctor`. It checks the application’s database connection and migration version.                                                                        |
| Recover the installation administrator | Run `docker compose exec api charweave admin recover --username admin --reason "Lost authenticator" --confirm`. Recovery resets the password and authenticator and revokes existing sessions. |
| Stop the stack                         | Use `docker compose down` to keep data and credentials. The `--volumes` flag deletes them.                                                                                                    |

[Back up PostgreSQL and its credentials](docs/recovery.md) before upgrading. Stop the gateway, API, and worker, check out the target revision, and run the corresponding `docker compose up --build -d --wait` command. Compose runs the database migrations before bringing the application back up. Keep backups in restricted encrypted storage and test restoration in a separate Compose project.

## How it works

```mermaid
flowchart LR
    Browser --> Gateway["Caddy gateway and React frontend"]
    Gateway -->|"/api/v1"| API["NestJS / Fastify API"]
    API --> DB[("PostgreSQL")]
    Migrations["Migration job"] --> DB
    Worker["Maintenance worker"] --> DB
```

Caddy serves the built frontend and forwards requests to the API on the same origin. The API checks workspace and project grants before reading or changing records. The migration job owns schema changes, and the maintenance worker removes expired sessions and request records. PostgreSQL data and installation credentials persist in named volumes.

## Develop and verify

Use Node.js 24.22.3 or a newer 24.x release, and pnpm 11.25.0.

```sh
pnpm install --frozen-lockfile
pnpm lint
pnpm typecheck
pnpm test
pnpm design:validate
pnpm build
```

Run the browser, API, and recovery suites on a disposable Docker Compose project:

```sh
export CHARWEAVE_PORT=18089
export CW_TEST_ORIGIN=http://localhost:18089
export CW_TEST_COMPOSE_PROJECT=charweave-test
export CW_TEST_ADMIN_PASSWORD="$(node -e 'process.stdout.write(require("node:crypto").randomBytes(24).toString("base64url"))')"

docker compose -p "$CW_TEST_COMPOSE_PROJECT" up --build -d --wait
pnpm exec playwright install chromium
pnpm test:e2e
pnpm test:integration
pnpm test:recovery
docker compose -p "$CW_TEST_COMPOSE_PROJECT" down --volumes
unset CW_TEST_ADMIN_PASSWORD
```

Set `CW_TEST_BROWSER_CHANNEL=chrome` to use an installed Google Chrome. The recovery test uses port 18092 for its temporary restore by default. Override it with `CW_TEST_RECOVERY_PORT` if needed. The cleanup command deletes the disposable stack’s volumes. The [verification workflow](.github/workflows/verify.yml) also shows how to run the HTTPS and MFA checks with Caddy’s local CA.

| Directory                                | Contents                                                                  |
| ---------------------------------------- | ------------------------------------------------------------------------- |
| [apps/web](apps/web)                     | React frontend and Chartaab theme integration                             |
| [apps/api](apps/api)                     | API, authorization, administrator CLI, and maintenance worker             |
| [packages/contracts](packages/contracts) | Shared request validation and response types                              |
| [packages/db](packages/db)               | PostgreSQL access and versioned migrations                                |
| [infra](infra)                           | Container builds, credential bootstrap, recovery, and Caddy configuration |
| [tests](tests)                           | Unit, integration, recovery, browser, and design checks                   |

The [CharWeave brand kit](brand/README.md) contains the design guidelines, tokens, and screen references.

See the [product architecture](CharWeave_Product_Architecture_and_Implementation.md) for the planned feature scope and API design. When reporting a problem to the maintainers, include the revision, deployment profile, and steps to reproduce. Share only logs and screenshots with credentials and private workspace data removed.

## Licensing

CharWeave's original application code, build configuration, and documentation are available under the [Apache License 2.0](LICENSE). The [NOTICE](NOTICE) describes the scope of the grant. The Chartaab theme, design tokens, branding, and screenshots are excluded from that grant.

The bundled fonts use the SIL Open Font License 1.1. Their copyright and license notices are in [packages/ui/tokens](packages/ui/tokens) and [brand/fonts-src](brand/fonts-src). Third-party software retains its respective licenses. Production web builds include notices for bundled JavaScript dependencies in `licenses/web-dependencies.md`, available at `/licenses/web-dependencies.md` in the Docker deployment.
