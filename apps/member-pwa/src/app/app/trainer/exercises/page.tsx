'use client';

import React from 'react';
import { getDictionary } from '@gym/localization';
import { AppShell } from '../../../../components/AppShell';
import { useAuthSession } from '../../../../components/AuthSessionProvider';
import { TrainerExerciseLibraryView } from '../../../../components/TrainerExerciseLibraryView';

export default function TrainerExercisesPage() {
  const { locale, session } = useAuthSession();
  const dict = getDictionary(locale);

  const workspace = session.roles.includes('GYM_OWNER')
    ? 'owner'
    : session.roles.includes('GYM_ADMIN')
      ? 'admin'
      : 'trainer';

  return (
    <AppShell workspace={workspace} title={dict.exerciseLibrary.title}>
      <TrainerExerciseLibraryView />
    </AppShell>
  );
}
