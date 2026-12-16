import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:http/http.dart' as http;
import 'package:mobile_scanner/mobile_scanner.dart';
import 'database.dart';

class CataloguePage extends StatefulWidget {
  const CataloguePage({super.key});
  @override
  State<CataloguePage> createState() => _CataloguePageState();
}

class _CataloguePageState extends State<CataloguePage> {
  final barcode = TextEditingController();
  final name = TextEditingController();
  final brand = TextEditingController();
  final volume = TextEditingController();
  final packaging = TextEditingController();
  final photo = TextEditingController();
  String category = 'Autre';
  bool loading = false;
  bool showForm = false;
  String message = 'Scannez une bouteille ou saisissez son code-barres.';
  final categories = const ['Eau minérale', 'Sodas / Jus', 'Boisson énergisante', 'Bière', 'Vin / Spiritueux', 'Autre'];

  @override
  void dispose() {
    barcode.dispose(); name.dispose(); brand.dispose();
    volume.dispose(); packaging.dispose(); photo.dispose();
    super.dispose();
  }

  Future<void> lookup(String code) async {
    final value = code.trim();
    if (value.length < 8 || value.length > 14) {
      setState(() => message = 'Code-barres invalide. Vérifiez les chiffres.');
      return;
    }
    setState(() { loading = true; message = 'Recherche du produit…'; });
    try {
      final known = (await MaquisDatabase.instance.catalogueDrinks())
          .where((p) => p['code_barres'] == value).toList();
      if (known.isNotEmpty) {
        final p = known.first;
        name.text = p['nom'] as String? ?? '';
        brand.text = p['marque'] as String? ?? '';
        category = p['categorie'] as String? ?? 'Autre';
        volume.text = p['volume'] as String? ?? '';
        packaging.text = p['emballage'] as String? ?? '';
        photo.text = p['photo_url'] as String? ?? '';
        setState(() { showForm = true; message = 'Boisson déjà présente dans le catalogue local. Vous pouvez compléter sa fiche.'; loading = false; });
        return;
      }
      final uri = Uri.https('world.openfoodfacts.org', '/api/v2/product/$value',
          {'fields': 'product_name,brands,categories,quantity,packaging,image_url'});
      final response = await http.get(uri, headers: {'User-Agent': 'MaquisPro-IGC/1.0'}).timeout(const Duration(seconds: 10));
      if (response.statusCode == 200) {
        final data = jsonDecode(response.body) as Map<String, dynamic>;
        final product = data['product'] as Map<String, dynamic>?;
        if (data['status'] == 1 && product != null) {
          name.text = (product['product_name'] ?? '').toString();
          brand.text = (product['brands'] ?? '').toString();
          volume.text = (product['quantity'] ?? '').toString();
          packaging.text = (product['packaging'] ?? '').toString();
          photo.text = (product['image_url'] ?? '').toString();
          final cats = (product['categories'] ?? '').toString().toLowerCase();
          category = cats.contains('water') ? 'Eau minérale' :
              cats.contains('beer') ? 'Bière' :
              cats.contains('soda') || cats.contains('juice') ? 'Sodas / Jus' :
              cats.contains('energy') ? 'Boisson énergisante' : 'Autre';
          setState(() { showForm = true; message = 'Informations trouvées. Vérifiez et complétez les champs avant l’enregistrement.'; });
        } else {
          setState(() { showForm = true; message = 'Produit non trouvé. Remplissez sa fiche manuellement.'; });
        }
      } else {
        setState(() { showForm = true; message = 'Recherche indisponible. Vous pouvez saisir les informations manuellement.'; });
      }
    } catch (_) {
      setState(() { showForm = true; message = 'Pas de réponse du service de recherche. Saisie manuelle disponible.'; });
    } finally {
      if (mounted) setState(() => loading = false);
    }
  }

  Future<void> save() async {
    try {
      await MaquisDatabase.instance.saveCatalogueDrink(
        barcode: barcode.text, name: name.text, brand: brand.text,
        category: category, volume: volume.text,
        packaging: packaging.text, photoUrl: photo.text,
      );
      if (!mounted) return;
      setState(() { message = 'Fiche enregistrée dans le catalogue local.'; showForm = false; });
      ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Boisson référencée. Aucune vente ni modification de stock effectuée.')));
    } catch (e) {
      setState(() => message = e.toString());
    }
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: const Text('Référencer une boisson')),
    body: ListView(padding: const EdgeInsets.all(16), children: [
      Card(child: Padding(padding: const EdgeInsets.all(12), child: Column(children: [
        const Text('Scanner catalogue — indépendant du scanner de vente',
          style: TextStyle(fontWeight: FontWeight.bold)),
        const SizedBox(height: 10),
        SizedBox(height: 190, child: MobileScanner(
          onDetect: (capture) {
            if (loading || capture.barcodes.isEmpty) return;
            final code = capture.barcodes.first.rawValue;
            if (code == null || code == barcode.text) return;
            barcode.text = code;
            lookup(code);
          },
        )),
        const SizedBox(height: 8),
        TextField(controller: barcode, keyboardType: TextInputType.number,
          decoration: const InputDecoration(labelText: 'Code-barres')),
        const SizedBox(height: 8),
        FilledButton.icon(onPressed: loading ? null : () => lookup(barcode.text),
          icon: const Icon(Icons.search), label: const Text('Rechercher / compléter')),
      ])),
      if (loading) const LinearProgressIndicator(),
      Padding(padding: const EdgeInsets.symmetric(vertical: 12), child: Text(message)),
      if (showForm) Card(child: Padding(padding: const EdgeInsets.all(14), child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          const Text('Fiche produit', style: TextStyle(fontSize: 18, fontWeight: FontWeight.bold)),
          TextField(controller: name, decoration: const InputDecoration(labelText: 'Nom de la boisson *')),
          TextField(controller: brand, decoration: const InputDecoration(labelText: 'Marque')),
          DropdownButtonFormField<String>(value: category, decoration: const InputDecoration(labelText: 'Catégorie'),
            items: categories.map((c) => DropdownMenuItem(value: c, child: Text(c))).toList(),
            onChanged: (v) { if (v != null) setState(() => category = v); }),
          TextField(controller: volume, decoration: const InputDecoration(labelText: 'Contenance (ex. 50 cl, 100 cl)')),
          TextField(controller: packaging, decoration: const InputDecoration(labelText: 'Emballage (verre, plastique, canette…)')),
          TextField(controller: photo, decoration: const InputDecoration(labelText: 'URL photo (facultatif)')),
          const SizedBox(height: 12),
          FilledButton.icon(onPressed: save, icon: const Icon(Icons.save), label: const Text('Enregistrer la fiche')),
        ],
      ))),
      const SizedBox(height: 16),
      const Text('Important : cette première version conserve le catalogue sur ce téléphone. Le partage entre plusieurs maquis nécessitera l’activation du backend cloud sécurisé.', style: TextStyle(fontSize: 12)),
    ]),
  );
}
