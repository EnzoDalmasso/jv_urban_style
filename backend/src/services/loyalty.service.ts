import { z } from 'zod';
import { supabase } from '../lib/supabase.js';
import { HttpError } from '../utils/httpError.js';
import { isMissingSchemaError } from '../utils/supabaseError.js';

export type LoyaltyReward = {
  stamp: number;
  label: string;
};

export type LoyaltyConfig = {
  enabled: boolean;
  stamps: number;
  rewards: LoyaltyReward[];
};

const defaultLoyaltyConfig: LoyaltyConfig = {
  enabled: true,
  stamps: 10,
  rewards: [
    { stamp: 5, label: '50% OFF' },
    { stamp: 10, label: 'GRATIS' }
  ]
};

// En modo demo la configuracion vive en memoria para poder probar el panel.
let demoLoyaltyConfig: LoyaltyConfig = structuredClone(defaultLoyaltyConfig);
const DEMO_VISITS = 3;

const rewardSchema = z.object({
  stamp: z.number().int().min(1).max(30),
  label: z.string().trim().min(1).max(24)
});

export const updateLoyaltySchema = z.object({
  enabled: z.boolean(),
  stamps: z.number().int().min(2).max(30),
  rewards: z.array(rewardSchema).max(10)
}).superRefine((value, ctx) => {
  const seen = new Set<number>();

  value.rewards.forEach((reward, index) => {
    if (reward.stamp > value.stamps) {
      ctx.addIssue({ code: 'custom', path: ['rewards', index, 'stamp'], message: 'El premio no puede estar después del último sello.' });
    }

    if (seen.has(reward.stamp)) {
      ctx.addIssue({ code: 'custom', path: ['rewards', index, 'stamp'], message: 'Hay dos premios en el mismo sello.' });
    }

    seen.add(reward.stamp);
  });
});

const cardQuerySchema = z.object({
  firstName: z.string().trim().min(2).max(60),
  lastName: z.string().trim().min(2).max(60)
});

type LoyaltyRow = {
  loyalty_enabled: boolean;
  loyalty_stamps: number;
  loyalty_rewards: unknown;
};

function toConfig(row: LoyaltyRow | null): LoyaltyConfig {
  if (!row) {
    return defaultLoyaltyConfig;
  }

  const rewards = z.array(rewardSchema).safeParse(row.loyalty_rewards);

  return {
    enabled: row.loyalty_enabled,
    stamps: row.loyalty_stamps,
    rewards: (rewards.success ? rewards.data : defaultLoyaltyConfig.rewards).sort((a, b) => a.stamp - b.stamp)
  };
}

export async function getLoyaltyConfig(): Promise<LoyaltyConfig> {
  if (!supabase) {
    return demoLoyaltyConfig;
  }

  const { data, error } = await supabase
    .from('shop_settings')
    .select('loyalty_enabled, loyalty_stamps, loyalty_rewards')
    .eq('id', true)
    .maybeSingle<LoyaltyRow>();

  if (error) {
    if (isMissingSchemaError(error)) {
      return { ...defaultLoyaltyConfig, enabled: false };
    }

    throw new HttpError(502, 'No se pudo obtener la tarjeta de fidelidad.', error);
  }

  return toConfig(data);
}

export async function updateLoyaltyConfig(rawInput: unknown) {
  const input = updateLoyaltySchema.parse(rawInput);
  const rewards = [...input.rewards].sort((a, b) => a.stamp - b.stamp);

  if (!supabase) {
    demoLoyaltyConfig = { ...input, rewards };
    return demoLoyaltyConfig;
  }

  const { data, error } = await supabase
    .from('shop_settings')
    .upsert({
      id: true,
      loyalty_enabled: input.enabled,
      loyalty_stamps: input.stamps,
      loyalty_rewards: rewards
    })
    .select('loyalty_enabled, loyalty_stamps, loyalty_rewards')
    .single<LoyaltyRow>();

  if (error) {
    if (isMissingSchemaError(error)) {
      throw new HttpError(409, 'Falta ejecutar la migración SQL de la tarjeta de fidelidad en Supabase.', error);
    }

    throw new HttpError(502, 'No se pudo guardar la tarjeta de fidelidad.', error);
  }

  return toConfig(data);
}

// ilike sin comodines compara sin distinguir mayusculas; se escapan %, _ y \ del nombre.
function exactInsensitive(value: string) {
  return value.replace(/\s+/g, ' ').replace(/[\\%_]/g, (char) => `\\${char}`);
}

async function countCompletedVisits(firstName: string, lastName: string) {
  if (!supabase) {
    return DEMO_VISITS;
  }

  // La función SQL compara sin tildes ("Agustin" = "Agustín"); si la migración todavía
  // no se ejecutó, se cae a la comparación sin distinguir mayúsculas.
  const { data: visits, error: rpcError } = await supabase.rpc('loyalty_visits', {
    p_first_name: firstName,
    p_last_name: lastName
  });

  if (!rpcError && typeof visits === 'number') {
    return visits;
  }

  if (rpcError && !isMissingSchemaError(rpcError) && rpcError.code !== 'PGRST202') {
    throw new HttpError(502, 'No se pudo consultar la tarjeta de fidelidad.', rpcError);
  }

  const { count, error } = await supabase
    .from('appointments')
    .select('id, clients!inner(first_name, last_name)', { count: 'exact', head: true })
    .eq('status', 'completed')
    .ilike('clients.first_name', exactInsensitive(firstName))
    .ilike('clients.last_name', exactInsensitive(lastName));

  if (error) {
    throw new HttpError(502, 'No se pudo consultar la tarjeta de fidelidad.', error);
  }

  return count ?? 0;
}

// Sellos de la tarjeta actual: con 10 visitas la tarjeta se ve completa, y la visita 11 arranca otra.
export async function getLoyaltyCard(rawQuery: unknown) {
  const query = cardQuerySchema.parse(rawQuery);
  const config = await getLoyaltyConfig();

  if (!config.enabled) {
    return { ...config, visits: 0, stamped: 0 };
  }

  const visits = await countCompletedVisits(query.firstName, query.lastName);
  const stamped = visits === 0 ? 0 : ((visits - 1) % config.stamps) + 1;

  return { ...config, visits, stamped };
}

const searchQuerySchema = z.object({
  q: z.string().trim().min(2).max(60)
});

type LoyaltySearchRow = {
  first_name: string;
  last_name: string;
  visits: number;
  last_visit: string | null;
};

// Clientes de ejemplo para probar el buscador en modo demo.
const demoPeople: LoyaltySearchRow[] = [
  { first_name: 'Enzo', last_name: 'Dalmasso', visits: 4, last_visit: new Date().toISOString() },
  { first_name: 'Agustín', last_name: 'Dalmasso', visits: 1, last_visit: new Date().toISOString() },
  { first_name: 'Juan', last_name: 'Pérez', visits: 10, last_visit: new Date().toISOString() }
];

function foldText(value: string) {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim().toLowerCase();
}

// Busca clientes por parte del nombre o apellido para que el barbero consulte su tarjeta.
export async function searchLoyaltyClients(rawQuery: unknown) {
  const { q } = searchQuerySchema.parse(rawQuery);
  const config = await getLoyaltyConfig();
  let rows: LoyaltySearchRow[];

  if (!supabase) {
    rows = demoPeople.filter((person) => foldText(`${person.first_name} ${person.last_name}`).includes(foldText(q)));
  } else {
    const { data, error } = await supabase.rpc('loyalty_search', { p_query: q });

    if (error) {
      if (isMissingSchemaError(error) || error.code === 'PGRST202') {
        throw new HttpError(409, 'Falta ejecutar la migración SQL del buscador de tarjetas en Supabase.', error);
      }

      throw new HttpError(502, 'No se pudo buscar clientes.', error);
    }

    rows = (data ?? []) as LoyaltySearchRow[];
  }

  return rows.map((row) => ({
    firstName: row.first_name,
    lastName: row.last_name,
    visits: row.visits,
    stamped: row.visits === 0 ? 0 : ((row.visits - 1) % config.stamps) + 1,
    lastVisit: row.last_visit
  }));
}

export type LoyaltyStampInfo = {
  stamp: number;
  stamps: number;
  reward: string | null;
};

type PersonName = { firstName: string; lastName: string };

// Misma comparación que la función SQL: sin tildes, sin mayúsculas y con espacios simples.
function personKey(person: PersonName) {
  return `${person.firstName} ${person.lastName}`
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

function toStampInfo(config: LoyaltyConfig, stamp: number): LoyaltyStampInfo {
  return {
    stamp,
    stamps: config.stamps,
    reward: config.rewards.find((reward) => reward.stamp === stamp)?.label ?? null
  };
}

async function visitsFor(person: PersonName) {
  if (!supabase) {
    const demo = demoPeople.find((item) => personKey({ firstName: item.first_name, lastName: item.last_name }) === personKey(person));
    return demo?.visits ?? DEMO_VISITS;
  }

  return countCompletedVisits(person.firstName, person.lastName);
}

// Sello que va a sumar el próximo corte de cada cliente (para avisar antes de cobrar).
// Devuelve un mapa vacío si la tarjeta está apagada o si falla la consulta: nunca
// bloquea el panel ni una reserva.
export async function getNextStamps(people: PersonName[]) {
  const result = new Map<string, LoyaltyStampInfo>();

  try {
    const config = await getLoyaltyConfig();

    if (!config.enabled) {
      return result;
    }

    const unique = new Map<string, PersonName>();
    people
      .filter((person) => person.firstName.trim() && person.lastName.trim())
      .forEach((person) => unique.set(personKey(person), person));

    const entries = await Promise.all([...unique].slice(0, 60).map(async ([key, person]) => {
      const visits = await visitsFor(person);
      return [key, toStampInfo(config, (visits % config.stamps) + 1)] as const;
    }));

    entries.forEach(([key, info]) => result.set(key, info));
  } catch (error) {
    console.warn('No se pudieron calcular los sellos de fidelidad.', error);
  }

  return result;
}

export function stampFor(map: Map<string, LoyaltyStampInfo>, person: PersonName) {
  return map.get(personKey(person)) ?? null;
}

// Sello que acaba de completar un cliente (después de marcar el turno como "Vino").
export async function getCompletedStamp(person: PersonName) {
  try {
    const config = await getLoyaltyConfig();

    if (!config.enabled) {
      return null;
    }

    const visits = await visitsFor(person);
    return visits === 0 ? null : toStampInfo(config, ((visits - 1) % config.stamps) + 1);
  } catch (error) {
    console.warn('No se pudo calcular el sello de fidelidad.', error);
    return null;
  }
}
