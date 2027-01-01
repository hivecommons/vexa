- **Calendar sync: a status write that fails no longer looks like a sync that never ran (#146).** When
  the sync ran but saving its status stamp failed, the calendar panel kept showing the old stamp and
  no log line said why. The server now writes a `calendar_stamp_store_failed` warning naming the
  calendar and the error's type; the write stays best-effort and never breaks the sync.
