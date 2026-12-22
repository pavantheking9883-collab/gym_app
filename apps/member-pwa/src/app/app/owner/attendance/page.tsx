'use client';

import React from 'react';
import { AppShell } from '../../../../components/AppShell';
import { AttendanceOperationsWorkspace } from '../../../../components/AttendanceOperationsWorkspace';

export default function OwnerAttendancePage() {
  return (
    <AppShell workspace="owner" title="Attendance Operations">
      <AttendanceOperationsWorkspace />
    </AppShell>
  );
}
