import type { Customer, EmailTemplateStage, TemplateStage } from '../types/crm';
import { formatCalendarDate, formatINR, getSubscriptionStatus } from './format';

export interface StarterTemplate {
  title: string;
  stage: TemplateStage;
  body: string;
}

export interface StarterEmailTemplate {
  title: string;
  stage: EmailTemplateStage;
  subject: string;
  body: string;
}

export const STARTER_TEMPLATES: readonly StarterTemplate[] = [
  {
    title: 'Follow-up after call',
    stage: 'general',
    body: 'Hi {{name}}, thank you for speaking with ShopSteward regarding {{category}}. Please reply here if you have any questions or would like to proceed.',
  },
  {
    title: 'Interested check-in',
    stage: 'interested',
    body: 'Hi {{name}}, checking in from ShopSteward about your {{category}} inquiry. Let us know when is a good time to finalize the details.',
  },
  {
    title: 'Hold reminder',
    stage: 'hold',
    body: 'Hi {{name}}, we have kept your {{category}} request on hold at ShopSteward. Message us whenever you are ready to move ahead.',
  },
  {
    title: 'Advance received',
    stage: 'advance',
    body: 'Hi {{name}}, we have received your advance payment of {{advance}} for {{category}} at ShopSteward. Thank you — we will keep you updated on the next step.',
  },
  {
    title: 'Subscription renewal reminder',
    stage: 'confirmed',
    body: 'Hi {{name}}, your ShopSteward subscription ({{plan_price}} for {{plan_days}} days) renews on {{renewal_date}}. Reply here whenever you would like to renew.',
  },
];

export const STARTER_EMAIL_TEMPLATES: readonly StarterEmailTemplate[] = [
  {
    title: 'Software delivered — welcome',
    stage: 'delivered',
    subject: 'Your ShopSteward software is live — welcome aboard',
    body: 'Hi {{name}},\n\nThank you for choosing ShopSteward for your {{category}} business. Your software has been delivered and your subscription is now active.\n\nPlan: {{plan_price}} for {{plan_days}} days\nNext renewal date: {{renewal_date}}\n\nIf you need any help getting started or have a question at any time, simply reply to this email or message us on WhatsApp.\n\nWarm regards,\nShopSteward',
  },
  {
    title: 'Renewal reminder',
    stage: 'renewal_soon',
    subject: 'Reminder: Your ShopSteward subscription renews on {{renewal_date}}',
    body: 'Hi {{name}},\n\nThis is a quick reminder that your ShopSteward subscription for {{category}} is due for renewal on {{renewal_date}} ({{days_left}}).\n\nRenewal plan: {{plan_price}} for {{plan_days}} days\n\nPlease reply to this email once you are ready to renew so your service continues without interruption.\n\nWarm regards,\nShopSteward',
  },
  {
    title: 'Subscription expired',
    stage: 'expired',
    subject: 'Your ShopSteward subscription expired on {{renewal_date}}',
    body: 'Hi {{name}},\n\nYour ShopSteward subscription for {{category}} ended on {{renewal_date}}.\n\nTo keep your software active and up to date, reply here to renew your plan ({{plan_price}} for {{plan_days}} days) or switch to a new period.\n\nWarm regards,\nShopSteward',
  },
  {
    title: 'Renewal confirmed',
    stage: 'renewed',
    subject: 'ShopSteward subscription renewed until {{renewal_date}}',
    body: 'Hi {{name}},\n\nThank you for renewing your ShopSteward subscription for {{category}}.\n\nPlan: {{plan_price}} for {{plan_days}} days\nNext renewal date: {{renewal_date}}\n\nWe appreciate your continued trust. Reply anytime if you need assistance.\n\nWarm regards,\nShopSteward',
  },
];

export function renderTemplateBody(templateBody: string, customer: Customer): string {
  const name = customer.name.trim() || 'there';
  const category = customer.category.trim() || 'your inquiry';
  const advance = customer.advance_amount > 0 ? formatINR(customer.advance_amount) : '₹0';
  const planPrice =
    customer.subscription_price > 0 ? formatINR(customer.subscription_price) : '₹0';
  const planDays = customer.subscription_days > 0 ? String(customer.subscription_days) : '0';
  const renewalDate = customer.subscription_renews_at
    ? formatCalendarDate(customer.subscription_renews_at)
    : 'upcoming date';

  const sub = getSubscriptionStatus(customer);
  const daysLeft =
    sub.state === 'expired' && sub.daysLeft !== null
      ? `expired ${Math.abs(sub.daysLeft)} days ago`
      : sub.state === 'renewing_soon' && sub.daysLeft === 0
        ? 'renews today'
        : sub.daysLeft !== null
          ? `${sub.daysLeft} ${sub.daysLeft === 1 ? 'day' : 'days'} left`
          : 'no active plan';

  return templateBody
    .replace(/\{\{\s*name\s*\}\}/gi, name)
    .replace(/\{\{\s*category\s*\}\}/gi, category)
    .replace(/\{\{\s*advance\s*\}\}/gi, advance)
    .replace(/\{\{\s*phone\s*\}\}/gi, customer.phone_display)
    .replace(/\{\{\s*plan_price\s*\}\}/gi, planPrice)
    .replace(/\{\{\s*plan_days\s*\}\}/gi, planDays)
    .replace(/\{\{\s*renewal_date\s*\}\}/gi, renewalDate)
    .replace(/\{\{\s*days_left\s*\}\}/gi, daysLeft);
}
