import type { MailJob } from '@crmclinicas/types';

export interface Rendered {
  subject: string;
  text: string;
  html: string;
}

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** Cabeçalhos de e-mail não podem ter quebras de linha (injeção de cabeçalho). */
export function oneLine(value: string): string {
  return value.replace(/[\r\n]+/g, ' ').trim();
}

function assertHttpLink(link: string): string {
  if (!/^https?:\/\/[^\s]+$/i.test(link)) throw new Error('Link inválido no job de e-mail');
  return link;
}

/** "terça-feira, 24 de novembro de 2026 às 14:30" no fuso da clínica. */
export function formatWhen(iso: string, timeZone: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) throw new Error('Data inválida no job de e-mail');
  const day = new Intl.DateTimeFormat('pt-BR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone,
  }).format(date);
  const time = new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone }).format(date);
  return `${day} às ${time}`;
}

function layout(title: string, bodyHtml: string): string {
  return `<!doctype html><html lang="pt-BR"><body style="margin:0;background:#f7f8fa;font-family:Arial,Helvetica,sans-serif;color:#0f172a">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" style="max-width:520px;background:#ffffff;border:1px solid #e2e8f0;border-radius:12px" cellpadding="0" cellspacing="0"><tr><td style="padding:28px">
<h1 style="margin:0 0 16px;font-size:20px">${escapeHtml(title)}</h1>
${bodyHtml}
</td></tr></table>
<p style="font-size:12px;color:#64748b;margin:16px 0 0">Enviado pelo CRMCLINICAS</p>
</td></tr></table></body></html>`;
}

function button(link: string, label: string): string {
  return `<p style="margin:24px 0"><a href="${escapeHtml(link)}" style="background:#0d9488;color:#ffffff;text-decoration:none;padding:12px 20px;border-radius:8px;display:inline-block;font-weight:bold">${escapeHtml(label)}</a></p>
<p style="font-size:12px;color:#64748b;word-break:break-all">Se o botão não funcionar, copie este endereço no navegador:<br>${escapeHtml(link)}</p>`;
}

function brDate(iso: string): string {
  const [y, m, d] = iso.split('-');
  return `${d}/${m}/${y}`;
}

type StockJob = Extract<MailJob, { kind: 'stock-expiry' }>;

function stockText(label: string, lines: StockJob['expired'], total: number): string {
  if (!lines.length) return '';
  const body = lines.map((l) => `- ${oneLine(l.itemName)} (lote ${oneLine(l.lotCode)}): ${l.quantity} ${oneLine(l.unit)}, validade ${brDate(l.expiresAt)}`).join('\n');
  return `${label} (${total}):\n${body}${total > lines.length ? `\n... e mais ${total - lines.length}` : ''}\n\n`;
}

function stockHtml(label: string, color: string, lines: StockJob['expired'], total: number): string {
  if (!lines.length) return '';
  const rows = lines
    .map((l) => `<tr><td style="padding:4px 8px 4px 0">${escapeHtml(oneLine(l.itemName))}<br><span style="color:#64748b;font-size:12px">lote ${escapeHtml(oneLine(l.lotCode))}</span></td><td style="padding:4px 8px;white-space:nowrap">${l.quantity} ${escapeHtml(oneLine(l.unit))}</td><td style="padding:4px 0;white-space:nowrap">${escapeHtml(brDate(l.expiresAt))}</td></tr>`)
    .join('');
  return `<h2 style="font-size:15px;margin:20px 0 6px;color:${color}">${escapeHtml(label)} (${total})</h2><table role="presentation" cellpadding="0" cellspacing="0" style="font-size:14px;width:100%">${rows}</table>${total > lines.length ? `<p style="font-size:13px;color:#64748b">… e mais ${total - lines.length}. Veja a lista completa no sistema.</p>` : ''}`;
}

export function render(job: MailJob): Rendered {
  switch (job.kind) {
    case 'password-reset': {
      const link = assertHttpLink(job.link);
      return {
        subject: 'Redefinição de senha — CRMCLINICAS',
        text: `Recebemos um pedido para redefinir a sua senha.\n\nAbra o link para escolher uma nova senha (ele expira em poucos minutos):\n${link}\n\nSe você não fez esse pedido, ignore este e-mail: sua senha continua a mesma.`,
        html: layout(
          'Redefinição de senha',
          `<p>Recebemos um pedido para redefinir a sua senha. O link expira em poucos minutos.</p>${button(link, 'Escolher nova senha')}<p style="font-size:13px;color:#64748b">Se você não fez esse pedido, ignore este e-mail: sua senha continua a mesma.</p>`,
        ),
      };
    }
    case 'user-invite': {
      const link = assertHttpLink(job.link);
      const clinic = oneLine(job.clinicName);
      return {
        subject: `Convite para acessar ${clinic}`,
        text: `Você foi convidado(a) para acessar o CRMCLINICAS da clínica ${clinic}.\n\nDefina a sua senha pelo link abaixo (válido por 3 dias):\n${link}\n\nSe você não esperava este convite, ignore este e-mail.`,
        html: layout(
          'Você foi convidado(a)',
          `<p>Você foi convidado(a) para acessar o CRMCLINICAS da clínica <strong>${escapeHtml(clinic)}</strong>. O link é válido por 3 dias.</p>${button(link, 'Definir minha senha')}<p style="font-size:13px;color:#64748b">Se você não esperava este convite, ignore este e-mail.</p>`,
        ),
      };
    }
    case 'stock-expiry': {
      const clinic = oneLine(job.clinicName);
      const link = job.stockUrl && /^https?:\/\//.test(job.stockUrl) ? job.stockUrl : null;
      const parts: string[] = [];
      if (job.expiredTotal) parts.push(`${job.expiredTotal} vencido${job.expiredTotal > 1 ? 's' : ''}`);
      if (job.expiringTotal) parts.push(`${job.expiringTotal} a vencer`);
      return {
        subject: `Validade do estoque: ${parts.join(' e ') || 'sem pendências'} — ${clinic}`,
        text: `Lotes do estoque de ${clinic} que precisam de atenção.\n\n${stockText('Já vencidos (não saem automaticamente: descarte informando o lote)', job.expired, job.expiredTotal)}${stockText(`Vencem em até ${job.windowDays} dias`, job.expiring, job.expiringTotal)}${link ? `Abrir o estoque: ${link}\n` : ''}`,
        html: layout(
          'Validade do estoque',
          `<p>Lotes de <strong>${escapeHtml(clinic)}</strong> que precisam de atenção.</p>${stockHtml('Já vencidos', '#b91c1c', job.expired, job.expiredTotal)}${stockHtml(`Vencem em até ${job.windowDays} dias`, '#b45309', job.expiring, job.expiringTotal)}${link ? button(link, 'Abrir o estoque') : ''}`,
        ),
      };
    }
    case 'appointment-reminder': {
      const when = formatWhen(job.startsAtIso, job.timeZone);
      const clinic = oneLine(job.clinicName);
      const patient = oneLine(job.patientName);
      const pro = oneLine(job.professionalName);
      const link = job.confirmUrl && /^https?:\/\//.test(job.confirmUrl) ? job.confirmUrl : null;
      return {
        subject: `Lembrete de consulta — ${clinic}`,
        text: `Olá, ${patient}!\n\nLembramos da sua consulta com ${pro}:\n${when}\nClínica: ${clinic}\n\n${link ? `Confirme ou cancele por aqui: ${link}\n\n` : ''}Precisa remarcar? Entre em contato com a clínica.`,
        html: layout(
          'Lembrete de consulta',
          `<p>Olá, <strong>${escapeHtml(patient)}</strong>!</p><p>Lembramos da sua consulta com <strong>${escapeHtml(pro)}</strong>:</p><p style="font-size:16px;margin:16px 0"><strong>${escapeHtml(when)}</strong><br><span style="color:#64748b">${escapeHtml(clinic)}</span></p>${link ? button(link, 'Confirmar ou cancelar') : ''}<p style="font-size:13px;color:#64748b">Precisa remarcar? Entre em contato com a clínica.</p>`,
        ),
      };
    }
  }
}


/** "ter., 24/11 às 14:30" no fuso da clínica (curto: SMS cobra por segmento). */
export function formatShortWhen(iso: string, timeZone: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) throw new Error('Data inválida no job de mensagem');
  const day = new Intl.DateTimeFormat('pt-BR', { weekday: 'short', day: '2-digit', month: '2-digit', timeZone }).format(date);
  const time = new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone }).format(date);
  return `${day} às ${time}`;
}

/** Texto do lembrete por mensagem curta e as variáveis (1..5) do template de WhatsApp. */
export function renderMessage(job: import('@crmclinicas/types').MessageJob): { body: string; variables: string[] } {
  const clinic = oneLine(job.clinicName);
  const first = oneLine(job.patientName).split(' ')[0];
  const pro = oneLine(job.professionalName);
  const when = formatShortWhen(job.startsAtIso, job.timeZone);
  const link = job.confirmUrl && /^https?:\/\/[^\s]+$/i.test(job.confirmUrl) ? job.confirmUrl : '';
  const body = `${clinic}: ${first}, lembrete da sua consulta com ${pro}, ${when}.${link ? ` Confirmar ou cancelar: ${link}` : ''} Para não receber lembretes por mensagem, avise a clínica.`;
  return { body, variables: [first, pro, when, clinic, link || '-'] };
}
