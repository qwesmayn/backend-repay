import { relations } from 'drizzle-orm';
import { deposits } from '../modules/deposits/schema/index.js';
import { conversions } from '../modules/exchange/schema/index.js';
import { invoiceQuotes, invoices, paymentLinks } from '../modules/invoices/schema/index.js';
import { ledgerAccounts, ledgerEntries, ledgerTransactions } from '../modules/ledger/schema/index.js';
import {
  merchants,
  oauthAccounts,
  users,
  withdrawalAddresses,
} from '../modules/merchants/schema/index.js';
import { payouts } from '../modules/payouts/schema/index.js';
import { addressReservations, depositAddresses } from '../modules/pool/schema/index.js';
import { apiKeys, projectSettings, projects } from '../modules/projects/schema/index.js';
import {
  providerAccounts,
  providerEvents,
  providerNetworks,
  providers,
} from '../modules/providers/schema/index.js';
import { reconciliationRuns } from '../modules/reconciliation/schema/index.js';
import { internalTransfers } from '../modules/transfers/schema/index.js';
import {
  webhookDeliveries,
  webhookEndpoints,
  webhookEvents,
} from '../modules/webhooks/schema/index.js';

// ── Аккаунты ──────────────────────────────────────────────────────────────

export const usersRelations = relations(users, ({ one, many }) => ({
  merchant: one(merchants),
  oauthAccounts: many(oauthAccounts),
}));

export const oauthAccountsRelations = relations(oauthAccounts, ({ one }) => ({
  user: one(users, { fields: [oauthAccounts.userId], references: [users.id] }),
}));

export const merchantsRelations = relations(merchants, ({ one, many }) => ({
  user: one(users, { fields: [merchants.userId], references: [users.id] }),
  projects: many(projects),
  withdrawalAddresses: many(withdrawalAddresses),
}));

export const withdrawalAddressesRelations = relations(withdrawalAddresses, ({ one, many }) => ({
  merchant: one(merchants, {
    fields: [withdrawalAddresses.merchantId],
    references: [merchants.id],
  }),
  payouts: many(payouts),
}));

// ── Проекты ───────────────────────────────────────────────────────────────

export const projectsRelations = relations(projects, ({ one, many }) => ({
  merchant: one(merchants, { fields: [projects.merchantId], references: [merchants.id] }),
  settings: one(projectSettings),
  apiKeys: many(apiKeys),
  invoices: many(invoices),
  paymentLinks: many(paymentLinks),
  conversions: many(conversions),
  payouts: many(payouts),
  webhookEndpoints: many(webhookEndpoints),
  webhookEvents: many(webhookEvents),
}));

export const projectSettingsRelations = relations(projectSettings, ({ one }) => ({
  project: one(projects, { fields: [projectSettings.projectId], references: [projects.id] }),
}));

export const apiKeysRelations = relations(apiKeys, ({ one }) => ({
  project: one(projects, { fields: [apiKeys.projectId], references: [projects.id] }),
}));

// ── Провайдеры ────────────────────────────────────────────────────────────

export const providersRelations = relations(providers, ({ many }) => ({
  accounts: many(providerAccounts),
  networks: many(providerNetworks),
  events: many(providerEvents),
}));

export const providerAccountsRelations = relations(providerAccounts, ({ one, many }) => ({
  provider: one(providers, {
    fields: [providerAccounts.providerId],
    references: [providers.id],
  }),
  parent: one(providerAccounts, {
    fields: [providerAccounts.parentId],
    references: [providerAccounts.id],
    relationName: 'provider_account_parent',
  }),
  subAccounts: many(providerAccounts, { relationName: 'provider_account_parent' }),
  depositAddresses: many(depositAddresses),
  deposits: many(deposits),
  transfersOut: many(internalTransfers, { relationName: 'internal_transfer_from' }),
  transfersIn: many(internalTransfers, { relationName: 'internal_transfer_to' }),
  reconciliationRuns: many(reconciliationRuns),
}));

export const providerNetworksRelations = relations(providerNetworks, ({ one }) => ({
  provider: one(providers, {
    fields: [providerNetworks.providerId],
    references: [providers.id],
  }),
}));

export const providerEventsRelations = relations(providerEvents, ({ one }) => ({
  provider: one(providers, { fields: [providerEvents.providerId], references: [providers.id] }),
}));

// ── Пул и платежи ─────────────────────────────────────────────────────────

export const depositAddressesRelations = relations(depositAddresses, ({ one, many }) => ({
  providerAccount: one(providerAccounts, {
    fields: [depositAddresses.providerAccountId],
    references: [providerAccounts.id],
  }),
  reservations: many(addressReservations),
}));

export const addressReservationsRelations = relations(addressReservations, ({ one, many }) => ({
  depositAddress: one(depositAddresses, {
    fields: [addressReservations.depositAddressId],
    references: [depositAddresses.id],
  }),
  invoice: one(invoices, { fields: [addressReservations.invoiceId], references: [invoices.id] }),
  deposits: many(deposits),
}));

export const invoicesRelations = relations(invoices, ({ one, many }) => ({
  project: one(projects, { fields: [invoices.projectId], references: [projects.id] }),
  paymentLink: one(paymentLinks, {
    fields: [invoices.paymentLinkId],
    references: [paymentLinks.id],
  }),
  quotes: many(invoiceQuotes),
  reservations: many(addressReservations),
  deposits: many(deposits),
}));

export const invoiceQuotesRelations = relations(invoiceQuotes, ({ one }) => ({
  invoice: one(invoices, { fields: [invoiceQuotes.invoiceId], references: [invoices.id] }),
}));

export const paymentLinksRelations = relations(paymentLinks, ({ one, many }) => ({
  project: one(projects, { fields: [paymentLinks.projectId], references: [projects.id] }),
  invoices: many(invoices),
}));

export const depositsRelations = relations(deposits, ({ one }) => ({
  providerAccount: one(providerAccounts, {
    fields: [deposits.providerAccountId],
    references: [providerAccounts.id],
  }),
  reservation: one(addressReservations, {
    fields: [deposits.reservationId],
    references: [addressReservations.id],
  }),
  invoice: one(invoices, { fields: [deposits.invoiceId], references: [invoices.id] }),
}));

export const internalTransfersRelations = relations(internalTransfers, ({ one }) => ({
  fromAccount: one(providerAccounts, {
    fields: [internalTransfers.fromAccountId],
    references: [providerAccounts.id],
    relationName: 'internal_transfer_from',
  }),
  toAccount: one(providerAccounts, {
    fields: [internalTransfers.toAccountId],
    references: [providerAccounts.id],
    relationName: 'internal_transfer_to',
  }),
}));

// ── Ledger и движения ─────────────────────────────────────────────────────

export const ledgerAccountsRelations = relations(ledgerAccounts, ({ many }) => ({
  entries: many(ledgerEntries),
}));

export const ledgerTransactionsRelations = relations(ledgerTransactions, ({ one, many }) => ({
  entries: many(ledgerEntries),
  createdByUser: one(users, { fields: [ledgerTransactions.createdBy], references: [users.id] }),
}));

export const ledgerEntriesRelations = relations(ledgerEntries, ({ one }) => ({
  transaction: one(ledgerTransactions, {
    fields: [ledgerEntries.txId],
    references: [ledgerTransactions.id],
  }),
  account: one(ledgerAccounts, {
    fields: [ledgerEntries.accountId],
    references: [ledgerAccounts.id],
  }),
}));

export const conversionsRelations = relations(conversions, ({ one }) => ({
  project: one(projects, { fields: [conversions.projectId], references: [projects.id] }),
  providerAccount: one(providerAccounts, {
    fields: [conversions.providerAccountId],
    references: [providerAccounts.id],
  }),
}));

export const payoutsRelations = relations(payouts, ({ one }) => ({
  project: one(projects, { fields: [payouts.projectId], references: [projects.id] }),
  withdrawalAddress: one(withdrawalAddresses, {
    fields: [payouts.withdrawalAddressId],
    references: [withdrawalAddresses.id],
  }),
  providerAccount: one(providerAccounts, {
    fields: [payouts.providerAccountId],
    references: [providerAccounts.id],
  }),
}));

// ── Вебхуки и сверка ──────────────────────────────────────────────────────

export const webhookEndpointsRelations = relations(webhookEndpoints, ({ one, many }) => ({
  project: one(projects, { fields: [webhookEndpoints.projectId], references: [projects.id] }),
  deliveries: many(webhookDeliveries),
}));

export const webhookEventsRelations = relations(webhookEvents, ({ one, many }) => ({
  project: one(projects, { fields: [webhookEvents.projectId], references: [projects.id] }),
  deliveries: many(webhookDeliveries),
}));

export const webhookDeliveriesRelations = relations(webhookDeliveries, ({ one }) => ({
  event: one(webhookEvents, {
    fields: [webhookDeliveries.eventId],
    references: [webhookEvents.id],
  }),
  endpoint: one(webhookEndpoints, {
    fields: [webhookDeliveries.endpointId],
    references: [webhookEndpoints.id],
  }),
}));

export const reconciliationRunsRelations = relations(reconciliationRuns, ({ one }) => ({
  providerAccount: one(providerAccounts, {
    fields: [reconciliationRuns.providerAccountId],
    references: [providerAccounts.id],
  }),
}));
