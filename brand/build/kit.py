"""Manifests for the screens, the UI stylesheet, the audit and the fonts. python kit.py"""
from cw import Manifest
from screens import SCREENS

NAMES = {
    "board": ("Board", "Columns are warps: each column's name sits on its thread, and every card carries it down its edge. Four columns fit at 1440 px."),
    "board-dark": ("Board, dark", "The same board in dark mode: light indigo, the canvas exactly #121316."),
    "board-move": ("Moving a card without a mouse", "A card's menu: Move to, with the current column ticked. After a move, a toast with Undo, and the orange weft on the card that landed."),
    "list": ("List", "Status as a shape and a word, overdue and due-soon dates, active filters as chips; results stay on screen while a search runs."),
    "issue": ("Issue", "The drawer: status, priority, assignee, due, created and updated, the description, and the activity on one thread."),
    "new-issue": ("New issue", "The error sits under the field that caused it; the dialog opens with focus in Title; Create another for runs of issues."),
    "project-access": ("Project access", "A people picker instead of typed usernames, a role on every row, and what each role can do."),
    "remove-access": ("Removing someone", "A confirmation that names the person, the project and what they lose; the button says what it does."),
    "teams": ("Teams", "A list of teams with member counts, one team open, Lead explained; adding someone confirms with Undo."),
    "mcp": ("MCP connections", "The token shown once, with Copy and a check that it was saved; actions grouped, role limits explained; expiry in plain words."),
    "sign-in": ("Sign in", "The form beside the woven panel: indigo warps, steel wefts, and one orange weft crossing."),
    "sign-in-code": ("Sign in, second step", "Its own calm step for the authenticator code, not a red error under the password."),
    "two-factor-setup": ("Turning on two-factor sign-in", "A QR code, the key in groups of four with Copy, and a six-box code field."),
    "recovery-codes": ("Recovery codes", "Copy and Download, and Continue only after confirming the codes are saved."),
    "admin-accounts": ("Accounts", "Status pills with a shape each; the account drawer with its next step first and a separate danger zone."),
    "audit-log": ("Audit log", "Sentences instead of event codes, readable sources, relative times with the exact time and zone on hover, filters and pages."),
    "empty-project": ("A project with no issues", "An empty state that says what an issue is and offers the next two actions."),
    "first-run-setup": ("First-run setup", "The command with Copy, and a page that moves on by itself once the first account exists."),
    "phone": ("Phone", "One column at a time with tabs, New issue within thumb reach, the issue as a sheet with Move to."),
}


def main():
    m = Manifest("kit")
    for s in SCREENS:
        t, d = NAMES[s["name"]]
        m.add("screens", f"screens/{s['name']}.png", s["name"], t, d, ["screen"])
    m.add("ui-kit", "ui/charweave.css", "charweave-css", "charweave.css", "The components the screens are built from, on the token file and the --cw-* names. Plain CSS: lift rules into styles.css.", ["css"])
    m.add("ui-kit", "ui-inventory.md", "ui-inventory", "UI inventory and audit", "Every current screen, component and icon, and 50 UX problems with file and line.", ["audit"])
    for f, slug, name, desc in [("IBMPlexSans[wdth,wght].ttf", "ibm-plex-sans", "IBM Plex Sans, variable", "The interface and titles."),
                                ("IBMPlexMono-Regular.ttf", "ibm-plex-mono-regular", "IBM Plex Mono Regular", "Issue keys, tokens, commands."),
                                ("IBMPlexMono-Medium.ttf", "ibm-plex-mono-medium", "IBM Plex Mono Medium", "Issue keys on cards."),
                                ("IBMPlexMono-SemiBold.ttf", "ibm-plex-mono-semibold", "IBM Plex Mono SemiBold", "Project key chips."),
                                ("Estedad[wght].ttf", "estedad", "Estedad, variable", "Persian names inside the interface.")]:
        m.add("fonts", f"fonts-src/{f}", slug, name, desc + " SIL Open Font License.", ["font"])
    m.save()


if __name__ == "__main__":
    main()
