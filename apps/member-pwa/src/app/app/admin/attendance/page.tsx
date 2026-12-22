'use client';

import React from 'react';
import { AppShell } from '../../../../components/AppShell';
import { AttendanceOperationsWorkspace } from '../../../../components/AttendanceOperationsWorkspace';

export default function AdminAttendancePage() {
  return (
    <AppShell workspace="admin" title="Attendance Operations">
      <AttendanceOperationsWorkspace />
    </AppShell>
  );
}
