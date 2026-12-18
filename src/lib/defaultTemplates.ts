import type { Customer, TemplateStage } from '../types/crm';
import { formatINR } from './format';

export interface StarterTemplate {
  title: string;
  stage: TemplateStage;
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
    title: 'Order confirmed',
    stage: 'confirmed',
    body: 'Hi {{name}}, your {{category}} order with ShopSteward is confirmed. Thank you for choosing us — reach out anytime if you need help.',
  },
];

export function renderTemplateBody(templateBody: string, customer: Customer): string {
  const name = customer.name.trim() || 'there';
  const category = customer.category.trim() || 'your inquiry';
  const advance = customer.advance_amount > 0 ? formatINR(customer.advance_amount) : '₹0';

  return templateBody
    .replace(/\{\{\s*name\s*\}\}/gi, name)
    .replace(/\{\{\s*category\s*\}\}/gi, category)
    .replace(/\{\{\s*advance\s*\}\}/gi, advance)
    .replace(/\{\{\s*phone\s*\}\}/gi, customer.phone_display);
}
