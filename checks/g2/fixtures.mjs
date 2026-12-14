import { randomInt, randomUUID } from "node:crypto";

export async function createCadastroFixture(client) {
	const tenantId = randomUUID();
	const channelAccountId = randomUUID();
	const professionalId = randomUUID();
	const serviceId = randomUUID();
	const calendarMappingId = randomUUID();
	const leadId = randomUUID();
	const phoneNormalized = `+55119${randomInt(10000000, 100000000)}`;
	await client.query(
		"INSERT INTO public.tenants(id,name,display_name,kind,timezone) VALUES ($1,'Empresa ficticia','Empresa ficticia','autonomous','America/Sao_Paulo')",
		[tenantId],
	);
	await client.query(
		"INSERT INTO public.channel_accounts(id,tenant_id,provider,instance_name,credential_ref) VALUES ($1,$2,'evolution',$3,'fixture-ref')",
		[channelAccountId, tenantId, `fixture-${channelAccountId}`],
	);
	await client.query(
		"INSERT INTO public.professionals(id,tenant_id,display_name,professional_type) VALUES ($1,$2,'Profissional ficticio','gardener')",
		[professionalId, tenantId],
	);
	await client.query(
		"INSERT INTO public.services(id,tenant_id,name,duration_minutes) VALUES ($1,$2,'Visita ficticia',45)",
		[serviceId, tenantId],
	);
	await client.query(
		"INSERT INTO public.professional_services(tenant_id,professional_id,service_id) VALUES ($1,$2,$3)",
		[tenantId, professionalId, serviceId],
	);
	await client.query(
		"INSERT INTO public.calendar_mappings(id,tenant_id,professional_id,provider,external_calendar_id,account_ref,timezone) VALUES ($1,$2,$3,'google',$4,'fixture-ref','America/Sao_Paulo')",
		[
			calendarMappingId,
			tenantId,
			professionalId,
			`fixture-${calendarMappingId}`,
		],
	);
	await client.query(
		"INSERT INTO public.leads(id,tenant_id,channel_account_id,phone_normalized) VALUES ($1,$2,$3,$4)",
		[leadId, tenantId, channelAccountId, phoneNormalized],
	);
	return {
		tenantId,
		channelAccountId,
		professionalId,
		serviceId,
		calendarMappingId,
		leadId,
		phoneNormalized,
	};
}
