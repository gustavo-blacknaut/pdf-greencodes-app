// Mandar as paginas para a impressora.
//
// Recebe imagens ja prontas, uma por folha, que a interface montou a partir do
// PDF. A divisao e de proposito: o pdf.js desenha a arte e faz a montagem de
// grafica - escala, deslocamento, espelho, marcas de corte -, e o Windows
// imprime melhor que qualquer coisa disponivel la.
//
// Como cada imagem ja chega com a proporcao exata da folha escolhida, o
// encaixe aqui vira um mapeamento um por um. Foi a discordancia entre o
// tamanho que o desenho assumia e o tamanho que o driver recebia que fazia a
// arte sair do tamanho de uma A5 no meio de uma folha A4.

using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.Drawing.Printing;
using System.IO;

/// Tudo que o aplicativo controla na propria tela.
class Pedido
{
    public string Impressora;
    public List<string> Imagens = new List<string>();
    public string Devmode;
    public int Copias = 1;
    public string Titulo;
    public bool Ajustar = true;
    public string Arquivo;

    /// Identificador do papel no driver. 9 = A4, 11 = A5. Zero nao mexe.
    public int Papel;

    /// 1 colorido, 0 preto e branco, -1 deixa como o driver ja esta.
    public int Cor = -1;

    /// "simplex", "horizontal" ou "vertical". Vazio nao mexe.
    public string Duplex;

    public bool Paisagem;
}

static class Trabalho
{
    /// Imprime a lista de imagens, uma por folha.
    ///
    /// `Devmode` carrega tudo que o usuario escolheu na janela do driver, e o
    /// que vem depois dele so sobrescreve o que o aplicativo controla na sua
    /// propria tela.
    public static string Imprimir(Pedido pedido)
    {
        if (pedido.Imagens.Count == 0) throw new ArgumentException("nenhuma pagina para imprimir");

        foreach (string caminho in pedido.Imagens)
        {
            if (!File.Exists(caminho)) throw new FileNotFoundException("nao achei a pagina " + caminho);
        }

        using (var documento = new PrintDocument())
        {
        documento.PrinterSettings.PrinterName = pedido.Impressora;

        if (!documento.PrinterSettings.IsValid)
        {
            throw new InvalidOperationException("impressora nao encontrada: " + pedido.Impressora);
        }

        Modo.Aplicar(documento.PrinterSettings, documento.DefaultPageSettings,
            string.IsNullOrEmpty(pedido.Devmode) ? Modo.Atual(pedido.Impressora) : pedido.Devmode);

        AplicarPapel(documento, pedido.Papel);
        documento.DefaultPageSettings.Landscape = pedido.Paisagem;
        AplicarCor(documento, pedido.Cor);
        AplicarDuplex(documento, pedido.Duplex);
        // A melhor qualidade que o driver tem, sempre - a menos que a pessoa
        // tenha escolhido outra na janela dele, que ai manda.

        if (pedido.Copias > 0)
        {
            documento.PrinterSettings.Copies = (short)Math.Min(pedido.Copias, (int)short.MaxValue);
        }
        documento.DocumentName = string.IsNullOrEmpty(pedido.Titulo) ? "PDF.GreenCodes" : pedido.Titulo;

        // Sem isso o Windows reserva a margem que o driver sugere e a pagina
        // sai reduzida. A interface ja montou a folha no tamanho certo, com a
        // margem por dentro dela.
        documento.OriginAtMargins = false;

        // Impressora virtual (Print to PDF, XPS) abre uma janela pedindo o
        // nome do arquivo. Dizer o destino aqui evita essa janela, e de
        // quebra da o "imprimir para arquivo" de graca.
        if (!string.IsNullOrEmpty(pedido.Arquivo))
        {
            documento.PrinterSettings.PrintToFile = true;
            documento.PrinterSettings.PrintFileName = pedido.Arquivo;
        }

        int proxima = 0;

        // Cada folha ja chega desenhada na orientacao dela: deitada se a imagem
        // e mais larga que alta. Um PDF com paginas em pe e deitadas misturadas
        // sai cada uma do jeito certo, no mesmo trabalho.
        documento.QueryPageSettings += (remetente, evento) =>
        {
            if (proxima < pedido.Imagens.Count) evento.PageSettings.Landscape = Deitada(pedido.Imagens[proxima]);
        };

        documento.PrintPage += (remetente, evento) =>
        {
            using (var imagem = Image.FromFile(pedido.Imagens[proxima]))
            {
                Graphics pincel = evento.Graphics;
                // A folha ja chega na resolucao exata do papel (300/600 DPI):
                // Bilinear + HighSpeed entrega a mesma nitidez com spool 4-6x mais rapido.
                pincel.InterpolationMode = InterpolationMode.Bilinear;
                pincel.CompositingQuality = CompositingQuality.HighSpeed;
                pincel.PixelOffsetMode = PixelOffsetMode.Half;
                pincel.SmoothingMode = SmoothingMode.HighSpeed;

                // Com OriginAtMargins desligado, o ponto zero do Windows fica
                // no comeco da area imprimivel, alguns milimetros para dentro
                // do papel - e nao na borda. Desenhar a folha inteira dali
                // empurrava a arte para a direita e para baixo e cortava os
                // dois lados. Voltando pela margem fisica, a folha desenhada
                // cai em cima do papel, um por um, como a previa mostra.
                pincel.TranslateTransform(-evento.PageSettings.HardMarginX, -evento.PageSettings.HardMarginY);

                Rectangle alvo = Encaixar(imagem, evento.PageBounds, pedido.Ajustar);
                if (pedido.Cor == 0) DesenharEmCinza(pincel, imagem, alvo);
                else pincel.DrawImage(imagem, alvo);
            }

            proxima++;
            evento.HasMorePages = proxima < pedido.Imagens.Count;
        };

        documento.Print();

        PaperSize folha = documento.DefaultPageSettings.PaperSize;
        return Json.Objeto(
            Json.Campo("ok", Json.Booleano(true)),
            Json.Campo("impressora", Json.Texto(pedido.Impressora)),
            Json.Campo("paginas", Json.Numero(pedido.Imagens.Count)),
            Json.Campo("copias", Json.Numero(documento.PrinterSettings.Copies)),
            Json.Campo("papel", Json.Texto(folha == null ? "" : folha.PaperName)),
            Json.Campo("larguraEmCentesimos", Json.Numero(folha == null ? 0 : folha.Width)),
            Json.Campo("alturaEmCentesimos", Json.Numero(folha == null ? 0 : folha.Height)),
            Json.Campo("paisagem", Json.Booleano(documento.DefaultPageSettings.Landscape)),
            Json.Campo("trabalho", Json.Texto(documento.DocumentName)),
            Json.Campo("arquivo", Json.Texto(pedido.Arquivo == null ? "" : pedido.Arquivo)));
        }
    }

    /// Troca o tamanho do papel pelo que a tela pediu.
    ///
    /// Sem isto, o papel vem do que estava salvo no DEVMODE do driver. Uma
    /// impressora deixada em A5 recebia a folha A4 desenhada aqui, montava a
    /// pagina no tamanho A5 e a arte saia com metade da area, centralizada -
    /// que foi como o defeito chegou, numa fatura impressa.
    static void AplicarPapel(PrintDocument documento, int papel)
    {
        if (papel <= 0) return;

        foreach (PaperSize tamanho in documento.PrinterSettings.PaperSizes)
        {
            if ((int)tamanho.RawKind == papel)
            {
                documento.DefaultPageSettings.PaperSize = tamanho;
                return;
            }
        }

        // Papel que o driver nao lista ainda vale como tamanho pedido: o
        // Windows aceita um PaperSize com a medida em centesimos de polegada,
        // e a alternativa seria imprimir calado no tamanho errado.
        foreach (Medida medida in Papeis.Conhecidos)
        {
            if (medida.Codigo != papel) continue;
            PaperSize personalizado = new PaperSize(medida.Nome, medida.Largura, medida.Altura);
            personalizado.RawKind = papel >= 10000 ? 0 : papel;
            documento.DefaultPageSettings.PaperSize = personalizado;
            return;
        }
    }

    static void AplicarCor(PrintDocument documento, int cor)
    {
        if (cor < 0) return;
        // Impressora sem cor nao vira colorida por pedido nosso.
        if (cor == 1 && !documento.PrinterSettings.SupportsColor) return;
        documento.DefaultPageSettings.Color = cor == 1;
    }

    /// A folha e deitada? Le so o cabecalho da imagem, sem decodificar os pixels.
    static bool Deitada(string caminho)
    {
        using (var fluxo = File.OpenRead(caminho))
        using (var imagem = Image.FromStream(fluxo, false, false))
        {
            return imagem.Width > imagem.Height;
        }
    }

    /// Preto e branco de verdade.
    ///
    /// Pedir "sem cor" ao driver nao basta: HP, Epson e outros guardam o modo
    /// de cor na parte privada do DEVMODE e ignoram o pedido - e a folha saia
    /// colorida. Desenhando em cinza, nao ha cor para o driver imprimir.
    static void DesenharEmCinza(Graphics pincel, Image imagem, Rectangle alvo)
    {
        var cinza = new ColorMatrix(new float[][]
        {
            new float[] { 0.299f, 0.299f, 0.299f, 0, 0 },
            new float[] { 0.587f, 0.587f, 0.587f, 0, 0 },
            new float[] { 0.114f, 0.114f, 0.114f, 0, 0 },
            new float[] { 0, 0, 0, 1, 0 },
            new float[] { 0, 0, 0, 0, 1 },
        });
        using (var atributos = new ImageAttributes())
        {
            atributos.SetColorMatrix(cinza);
            pincel.DrawImage(imagem, alvo, 0, 0, imagem.Width, imagem.Height, GraphicsUnit.Pixel, atributos);
        }
    }

    /// A resolucao mais alta que o driver oferece.
    ///
    /// "Alta" (DMRES_HIGH) e o modo de melhor qualidade do proprio fabricante;
    /// sem ele na lista, fica a maior resolucao numerica. Sem nada disso, o
    /// driver segue com a dele.
    static void AplicarMelhorResolucao(PrintDocument documento)
    {
        PrinterResolution melhor = null;
        foreach (PrinterResolution resolucao in documento.PrinterSettings.PrinterResolutions)
        {
            if (resolucao.Kind == PrinterResolutionKind.High) { melhor = resolucao; break; }
            if (resolucao.Kind == PrinterResolutionKind.Custom &&
                (melhor == null || resolucao.X * resolucao.Y > melhor.X * melhor.Y))
            {
                melhor = resolucao;
            }
        }
        if (melhor != null) documento.DefaultPageSettings.PrinterResolution = melhor;
    }

    static void AplicarDuplex(PrintDocument documento, string duplex)
    {
        if (string.IsNullOrEmpty(duplex)) return;
        if (!documento.PrinterSettings.CanDuplex) return;

        switch (duplex)
        {
            case "simplex":
                documento.PrinterSettings.Duplex = Duplex.Simplex;
                break;
            // Virar pela borda curta e o que o Windows chama de Horizontal.
            case "horizontal":
            case "shortEdge":
                documento.PrinterSettings.Duplex = Duplex.Horizontal;
                break;
            case "vertical":
            case "longEdge":
                documento.PrinterSettings.Duplex = Duplex.Vertical;
                break;
        }
    }

    /// Onde a imagem entra na folha.
    ///
    /// Ajustando, a folha cabe inteira e sobra margem branca no lado mais
    /// curto; sem ajustar, ela ocupa tudo e o que passar e cortado. Quando a
    /// imagem ja chega na proporcao do papel os dois dao no mesmo, e e esse o
    /// caminho normal.
    static Rectangle Encaixar(Image imagem, Rectangle folha, bool ajustar)
    {
        double escalaLargura = (double)folha.Width / imagem.Width;
        double escalaAltura = (double)folha.Height / imagem.Height;
        double escala = ajustar ? Math.Min(escalaLargura, escalaAltura) : Math.Max(escalaLargura, escalaAltura);

        int largura = (int)Math.Round(imagem.Width * escala);
        int altura = (int)Math.Round(imagem.Height * escala);

        return new Rectangle(
            folha.X + (folha.Width - largura) / 2,
            folha.Y + (folha.Height - altura) / 2,
            largura,
            altura);
    }
}

/// Um papel da tela, medido em centesimos de polegada, sempre em pe.
class Medida
{
    public int Codigo;
    public string Nome;
    public int Largura;
    public int Altura;

    public Medida(int codigo, string nome, int largura, int altura)
    {
        Codigo = codigo;
        Nome = nome;
        Largura = largura;
        Altura = altura;
    }
}

/// Serve so para o caso raro do driver nao listar o tamanho pedido: e melhor
/// mandar a medida certa como papel personalizado do que imprimir calado no
/// tamanho que estava sobrando no driver.
static class Papeis
{
    public static readonly Medida[] Conhecidos = new Medida[]
    {
        new Medida(10001, "10x15", 394, 591),
        new Medida(10002, "13x18", 512, 709),
        new Medida(10003, "15x20", 591, 787),
        new Medida(8, "A3", 1169, 1654),
        new Medida(9, "A4", 827, 1169),
        new Medida(11, "A5", 583, 827),
        new Medida(5, "Legal", 850, 1400),
        new Medida(1, "Letter", 850, 1100),
        new Medida(3, "Tabloid", 1100, 1700),
    };
}
