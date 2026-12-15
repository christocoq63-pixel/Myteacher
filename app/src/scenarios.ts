// Catalogue des mises en situation : même fichier que l'agent (shared/scenarios.json).
import catalog from '../../shared/scenarios.json' with { type: 'json' };

export type Scenario = {
  id: string;
  level: string;
  emoji: string;
  title: string;
  description: string;
  user_role_fr: string;
};

export const SCENARIOS = catalog.scenarios as Scenario[];

export const LEVEL_LABELS: Record<string, string> = {
  beginner: 'Débutant',
  intermediate: 'Intermédiaire',
  advanced: 'Avancé',
};

export function scenarioById(id: string): Scenario | undefined {
  return SCENARIOS.find((s) => s.id === id);
}
