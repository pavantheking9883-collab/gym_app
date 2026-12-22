'use client';

import React from 'react';
import { AppShell } from '../../../../components/AppShell';
import { AttendanceOperationsWorkspace } from '../../../../components/AttendanceOperationsWorkspace';

export default function StaffAttendancePage() {
  return (
    <AppShell workspace="staff" title="Front-Desk Attendance">
      <AttendanceOperationsWorkspace />
    </AppShell>
  );
}
