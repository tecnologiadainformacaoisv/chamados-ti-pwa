// Controle de Acessos (2026-12-29). Cliente das rotas /admin/colaboradores (só admin), regras de "Revisar"
// e a leitura dos CSV exportados do Titan e do OMIE.

import { adminRequest } from "@/lib/api"
import { adminPost, type EquipTipo } from "@/lib/equipamentos-api"

export type ColabTipo = "colaborador" | "conta" | "setorial"
export type TitanSituacao = "ativo" | "suspenso" | "inativo"
export type OmieSituacao = "ativo" | "revogado"
export type ItemRevogacao = "titan" | "omie" | "chamados" | "equipamento"

export type Colaborador = {
  id: string
  nome: string
  tipo: ColabTipo
  email: string | null
  cargo: string | null
  setor: string | null
  /** Onde a pessoa trabalha (escritório, município ou unidade de saúde). */
  unidade: string | null
  /** Só em conta adicional: a pessoa que responde por ela. */
  titular_id: string | null
  gmail: string | null
  telefone: string | null
  titan_situacao: TitanSituacao | null
  titan_nivel: number | null
  omie_usuario: string | null
  omie_situacao: OmieSituacao | null
  omie_grupo: string | null
  observacao: string | null
  desligado_em: number | null
  rev_titan_em: number | null
  rev_omie_em: number | null
  rev_chamados_em: number | null
  rev_equipamento_em: number | null
  /** Ligados pelo e-mail, montados pelo Worker. */
  equipamentos: { id: string; tipo: EquipTipo; tombamento: string | null; identificacao: string | null; marca: string | null; modelo: string | null; anydesk: string | null }[]
  chamados: { nome: string; ativo: boolean } | null
  /** Montados aqui, a partir de titular_id. */
  titular?: string | null
  contas?: Colaborador[]
}

export type ColabDados = Partial<
  Pick<Colaborador, "nome" | "tipo" | "email" | "cargo" | "setor" | "unidade" | "titular_id" | "gmail" | "telefone"
    | "titan_situacao" | "titan_nivel" | "omie_usuario" | "omie_situacao" | "omie_grupo" | "observacao">
> & { desligado?: boolean; revogado?: Partial<Record<ItemRevogacao, boolean>> }

export type ColabEvento = { id: string; campo: string; de_valor: string | null; para_valor: string | null; autor: string | null; created_at: number }

export const TIPO_LABEL: Record<ColabTipo, string> = { colaborador: "Pessoa", conta: "Conta adicional", setorial: "Conta institucional" }

export const CARGOS = ["Aprendiz", "Auxiliar", "Assistente", "Analista", "Assessoria", "Supervisão", "Coordenação", "Superintendência", "Diretoria", "Recepção", "Motorista"]
export const TITAN_LABEL: Record<TitanSituacao, string> = { ativo: "Ativo", suspenso: "Suspenso", inativo: "Inativo" }
export const OMIE_LABEL: Record<OmieSituacao, string> = { ativo: "Ativo", revogado: "Revogado" }

/** Valor gravado -> texto da tela (conferência do CSV e histórico). */
export function rotuloValor(campo: string, v: string | number | null | undefined): string {
  if (v == null || v === "") return "vazio"
  const s = String(v)
  const mapas: Record<string, Record<string, string>> = { tipo: TIPO_LABEL, titan_situacao: TITAN_LABEL, omie_situacao: OMIE_LABEL }
  return mapas[campo]?.[s] ?? s
}

const DOMINIO = "@institutosaovicente.com.br"

/** Por que a ficha merece atenção. Lista vazia = nada a conferir. */
export function motivosRevisar(c: Colaborador): string[] {
  const motivos: string[] = []
  const omieAtivo = c.omie_situacao === "ativo"
  if (c.desligado_em) {
    if (c.titan_situacao === "ativo") motivos.push("Desligado com Titan ativo")
    if (omieAtivo) motivos.push("Desligado com OMIE ativo")
    if (c.chamados?.ativo) motivos.push("Desligado com cadastro ativo no Chamados")
    if (c.contas?.some((x) => x.titan_situacao === "ativo" || x.omie_situacao === "ativo")) motivos.push("Desligado com conta adicional ativa")
    if (c.equipamentos.length && !c.rev_equipamento_em) motivos.push("Desligado com equipamento")
  } else if (omieAtivo && (c.titan_situacao === "suspenso" || c.titan_situacao === "inativo")) {
    motivos.push("Titan parado, mas OMIE ativo")
  }
  if (c.tipo === "conta" && !c.titular_id) motivos.push("Conta sem titular")
  if (omieAtivo && c.omie_grupo === "Administrador") {
    if (c.tipo === "setorial") motivos.push("Conta institucional é Administrador no OMIE")
    else if (c.email && !c.email.endsWith(DOMINIO)) motivos.push("E-mail de fora é Administrador no OMIE")
  }
  return motivos
}

export async function fetchColaboradores(secret: string): Promise<{ colaboradores: Colaborador[] }> {
  const { colaboradores } = await adminRequest<{ colaboradores: Colaborador[] }>(secret, "/colaboradores")
  const nomes = new Map(colaboradores.map((c) => [c.id, c.nome]))
  return {
    colaboradores: colaboradores.map((c) => ({
      ...c,
      titular: c.titular_id ? (nomes.get(c.titular_id) ?? null) : null,
      contas: colaboradores.filter((x) => x.titular_id === c.id),
    })),
  }
}
export const passarConta = (secret: string, id: string, para: string) => adminPost(secret, `/colaboradores/${id}/passar-conta`, { para })
export const fetchColaboradorEventos = (secret: string, id: string) => adminRequest<{ eventos: ColabEvento[] }>(secret, `/colaboradores/${id}/eventos`)
export const salvarColaborador = (secret: string, dados: ColabDados, id?: string) =>
  adminPost<{ id?: string; ok?: boolean }>(secret, `/colaboradores${id ? `/${id}` : ""}`, dados)
export const excluirColaborador = (secret: string, id: string) => adminPost(secret, `/colaboradores/${id}/excluir`, {})

// ---------------- Importação do CSV ----------------

const chave = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "")

/** Lê o arquivo exportado: UTF-8 ou, se vier com acento quebrado, Windows-1252. Separador ";" ou ",". */
export function lerCsv(bytes: ArrayBuffer): Record<string, string>[] {
  let texto = new TextDecoder("utf-8").decode(bytes)
  if (texto.includes("\ufffd")) texto = new TextDecoder("windows-1252").decode(bytes)
  texto = texto.replace(/^\ufeff/, "")
  const primeira = texto.split("\n")[0]
  const sep = primeira.split(";").length >= primeira.split(",").length ? ";" : ","
  const linhas: string[][] = []
  let linha: string[] = []
  let campo = ""
  let aspas = false
  for (let i = 0; i < texto.length; i++) {
    const ch = texto[i]
    if (aspas) {
      if (ch !== '"') campo += ch
      else if (texto[i + 1] === '"') { campo += '"'; i++ }
      else aspas = false
    } else if (ch === '"') aspas = true
    else if (ch === sep) { linha.push(campo.trim()); campo = "" }
    else if (ch === "\n") { linha.push(campo.trim()); linhas.push(linha); linha = []; campo = "" }
    else campo += ch
  }
  linha.push(campo.trim())
  linhas.push(linha)
  const [cabecalho, ...resto] = linhas.filter((l) => l.some(Boolean))
  if (!cabecalho) return []
  return resto.map((l) => Object.fromEntries(cabecalho.map((h, i) => [chave(h), l[i] ?? ""])))
}

export type Mudanca = {
  /** Vazio = pessoa nova. */
  id: string | null
  nome: string
  dados: ColabDados
  campos: { rotulo: string; de: string; para: string }[]
  /** E-mail cortado casou com uma ficha de outro nome: vem desmarcada para a pessoa conferir. */
  conferir?: string
}
export type Comparacao = {
  sistema: "titan" | "omie"
  mudancas: Mudanca[]
  /** Linhas do arquivo que não deu para ligar a ninguém com segurança. */
  semPar: string[]
  /** Fichas ativas neste sistema que não vieram no arquivo. */
  ausentes: string[]
}

const cortado = (email: string) => email.includes("..") || email.includes("…")

function doArquivo(sistema: "titan" | "omie", l: Record<string, string>): [keyof ColabDados, string, string | number][] {
  const situacao = chave(l.situacao ?? "")
  const campos: [keyof ColabDados, string, string | number][] = []
  const texto = (k: keyof ColabDados, rotulo: string, v: string | undefined) => { if (v) campos.push([k, rotulo, v]) }
  if (sistema === "titan") {
    if (situacao === "ativo" || situacao === "suspenso" || situacao === "inativo") campos.push(["titan_situacao", "Situação no Titan", situacao])
    const nivel = Number(/[123]/.exec(l.niveldeacesso ?? "")?.[0])
    if (nivel) campos.push(["titan_nivel", "Nível", nivel])
    // Cargo e setor não vêm do arquivo: a fonte é a ficha, com listas fechadas.
    texto("telefone", "Telefone", l.telefone)
  } else {
    if (situacao === "aceito" || situacao === "ativo") campos.push(["omie_situacao", "Situação no OMIE", "ativo"])
    else if (situacao === "cancelado" || situacao === "inativo") campos.push(["omie_situacao", "Situação no OMIE", "revogado"])
    texto("omie_grupo", "Grupo no OMIE", l.grupo)
  }
  return campos
}

/** Compara o arquivo com o que está no sistema. Não grava nada; e-mail cortado só serve para localizar. */
export function compararCsv(linhas: Record<string, string>[], atuais: Colaborador[]): Comparacao {
  if (!linhas.length) throw new Error("Arquivo vazio.")
  const colunas = Object.keys(linhas[0])
  if (!colunas.includes("emailcorporativo")) throw new Error('Não encontrei a coluna "E-mail Corporativo".')
  const sistema = colunas.includes("niveldeacesso") ? "titan" : colunas.includes("grupo") ? "omie" : null
  if (!sistema) throw new Error("Não reconheci o arquivo: esperava o CSV do Titan ou do OMIE.")

  const mudancas: Mudanca[] = []
  const semPar: string[] = []
  const vistos = new Set<string>()
  for (const l of linhas) {
    const email = (l.emailcorporativo ?? "").toLowerCase()
    const nome = l.nomecompleto || email
    if (!email) { semPar.push(`${nome}: sem e-mail`); continue }
    const inicio = email.split(/\.\.|…/)[0]
    if (!inicio) { semPar.push(`${nome}: e-mail ilegível`); continue }
    const candidatos = atuais.filter((c) => c.email && (cortado(email) ? c.email.startsWith(inicio) : c.email === email))
    if (candidatos.length > 1) { semPar.push(`${nome}: o e-mail cortado serve para mais de uma ficha`); continue }
    const atual = candidatos[0]
    const repetida = atual ? vistos.has(atual.id) : mudancas.some((m) => m.id === null && m.dados.email === email)
    if (repetida) { semPar.push(`${nome}: linha repetida para a mesma pessoa`); continue }
    const novos = doArquivo(sistema, l)
    if (atual) {
      vistos.add(atual.id)
      const diferentes = novos.filter(([k, , v]) => String(atual[k as keyof Colaborador] ?? "") !== String(v))
      if (diferentes.length) {
        mudancas.push({
          id: atual.id,
          nome: atual.nome,
          dados: Object.fromEntries(diferentes.map(([k, , v]) => [k, v])),
          conferir: cortado(email) && chave(l.nomecompleto ?? "") !== chave(atual.nome) ? `No arquivo: ${nome} (${email})` : undefined,
          campos: diferentes.map(([k, rotulo, v]) => ({ rotulo, de: rotuloValor(k, atual[k as keyof Colaborador] as string | number | null), para: rotuloValor(k, v) })),
        })
      }
    } else if (cortado(email)) {
      semPar.push(`${nome}: e-mail cortado e sem ficha com esse começo`)
    } else {
      mudancas.push({
        id: null,
        nome,
        dados: { nome, email, ...Object.fromEntries(novos.map(([k, , v]) => [k, v])) },
        campos: novos.map(([k, rotulo, v]) => ({ rotulo, de: "", para: rotuloValor(k, v) })),
      })
    }
  }
  const ausentes = atuais
    .filter((c) => !vistos.has(c.id) && (sistema === "titan" ? c.titan_situacao === "ativo" : c.omie_situacao === "ativo"))
    .map((c) => c.nome)
  return { sistema, mudancas, semPar, ausentes }
}
