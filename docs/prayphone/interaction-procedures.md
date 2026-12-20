# Answer the warm line

You are the **agent**: you receive calls on `/agent`. The person at the kiosk or on the phone app is the **caller**. Use your site's instructions for what to say and how to escalate; the console does not supply a response script.

## Get ready

Sign in to Atlas with your own staff account. T2B Peer Resident, T3A Peer Navigator, T4 Supervisor and T4+ Coordinator have warm-line access by default. An exception can change an ordinary staff member's access; a Coordinator has system-administrator access. A partner account has no warm-line grant by role. If the controls are missing, have the coordinator check [warm-line access](../it/prayphone.md). You do not need fleet access to answer calls.

Click or tap the Atlas tab to prepare audio and, if offered, allow notifications. A keypress also prepares the ringtone. Until the browser permits playback you may see a red icon without hearing a chime.

## Take a call

1. A caller presses **0**. On a kiosk the handset must be up; selecting a clip does not alert the agent. The green number on the Atlas phone icon is the number of waiting calls. A red icon signals a current ring from an enabled caller class. A caller can be waiting even if that class is silenced.
2. Press the **phone icon** near Account Settings to open the agent console in a separate window when popups are permitted. The **warm line** menu opens the same console in the current tab. The icon-opened console leaves the chime to its Atlas opener; a console without an opener can play its own ringtone.
3. Select the waiting caller and press **answer call**. The four queue labels are kiosk (white), anonymous (grey), enrollee (deep green) and prospective (yellow). Phone-app calls use the mobile caller's sign-in/person match; a label is not clinical verification. The console does not answer automatically.
4. Allow the browser's camera and microphone. If camera access fails, the console can join with microphone only; if both fail, receive-only. Pressing **answer call** silences the chime before media connects. Check the room state: it becomes joined when both caller and agent are recorded there. The main pane is the other person's picture; the smaller corner is yours. A self-preview does not prove the caller can see or hear you.
5. Press **end call** to finish the connected session. Replacing the kiosk handset also ends that session and restores the local loop. A connected call is no longer counted as waiting. After ending the session, use the console's **return to Atlas** control if shown, or return to the Atlas tab.

**Reject call** declines only the selected waiting caller. **Clear queue** asks for confirmation, then rejects waiting sessions **across all four queues**, not just the selected row or class. It does not end an already connected call. Check the refreshed queue for calls still waiting. Use **end call**, not **clear queue**, to finish a conversation.

## If something does not work

- **No green count:** zero is normal when no one is waiting, even with online kiosks. If you know a caller is still waiting, open the console to check its queue; a stale count is not evidence that a phone is offline.
- **No red icon or no sound:** check that the caller pressed `0` and stayed off-hook. Look at the console queue. Silence for a caller class, browser audio permission, and a failed ring notification are distinct from a failed call.
- **Connected but no sound or picture:** check the agent's microphone/camera permissions and selected devices, then the kiosk handset audio or camera. If necessary, end this session and have the caller place a fresh one. Operators can use the [troubleshooting guide](troubleshooting.md).
