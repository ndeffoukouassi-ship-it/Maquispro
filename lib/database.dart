import 'package:sqflite/sqflite.dart';
import 'models.dart';
import 'maquis_profile.dart';

const _catalogueTable = '''
CREATE TABLE IF NOT EXISTS catalogue_boissons (
  code_barres TEXT PRIMARY KEY, nom TEXT NOT NULL, marque TEXT,
  categorie TEXT, volume TEXT, emballage TEXT, photo_url TEXT,
  cree_le_ms INTEGER NOT NULL
)''';

const _profileTable = '''
CREATE TABLE IF NOT EXISTS maquis_profile (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  nom TEXT NOT NULL, proprietaire TEXT NOT NULL,
  gerant TEXT NOT NULL, telephone TEXT NOT NULL,
  ville TEXT NOT NULL, adresse TEXT NOT NULL,
  configure_le_ms INTEGER NOT NULL
)''';

/// Base de démonstration LOCALE. Non synchronisée avec Firebase.
class MaquisDatabase {
  MaquisDatabase._();
  static final MaquisDatabase instance = MaquisDatabase._();
  late Database _db;

  Future<void> open() async {
    final base = await getDatabasesPath();
    _db = await openDatabase('$base/maquispro_test_v1.db', version: 3,
      onUpgrade: (db, oldVersion, newVersion) async {
        if (oldVersion < 2) await db.execute(_profileTable);
        if (oldVersion < 3) await db.execute(_catalogueTable);
      },
      onCreate: (db, version) async {
        await db.execute(_profileTable);
        await db.execute(_catalogueTable);
        await db.execute('''CREATE TABLE boissons (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          nom TEXT NOT NULL, code_barres TEXT UNIQUE,
          prix_achat INTEGER NOT NULL CHECK(prix_achat >= 0),
          prix_vente INTEGER NOT NULL CHECK(prix_vente > 0),
          stock INTEGER NOT NULL CHECK(stock >= 0))''');
        await db.execute('''CREATE TABLE ventes (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          id_boisson INTEGER NOT NULL, boisson TEXT NOT NULL,
          serveur TEXT NOT NULL, prix_achat INTEGER NOT NULL,
          prix_vente INTEGER NOT NULL, date_ms INTEGER NOT NULL)''');
        await db.execute('''CREATE TABLE depenses (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          libelle TEXT NOT NULL, montant INTEGER NOT NULL CHECK(montant >= 0),
          date_ms INTEGER NOT NULL)''');
        await db.insert('boissons', {
          'nom':'Castel 65 cl','code_barres':null,
          'prix_achat':550,'prix_vente':650,'stock':24,
        });
      },
    );
  }

  Future<void> saveCatalogueDrink({required String barcode, required String name,
    String? brand, String? category, String? volume, String? packaging,
    String? photoUrl}) async {
    final code = barcode.trim();
    if (code.length < 8 || code.length > 14 || name.trim().isEmpty) {
      throw ArgumentError('Code-barres ou nom de boisson invalide.');
    }
    await _db.insert('catalogue_boissons', {
      'code_barres': code, 'nom': name.trim(),
      'marque': brand?.trim(), 'categorie': category,
      'volume': volume?.trim(), 'emballage': packaging?.trim(),
      'photo_url': photoUrl?.trim(),
      'cree_le_ms': DateTime.now().millisecondsSinceEpoch,
    }, conflictAlgorithm: ConflictAlgorithm.replace);
  }

  Future<List<Map<String, Object?>>> catalogueDrinks() =>
      _db.query('catalogue_boissons', orderBy: 'nom COLLATE NOCASE ASC');

  /// Un seul établissement de démonstration par installation locale.
  /// La séparation multi-maquis sécurisée sera assurée par Firebase Auth + Firestore.
  Future<MaquisProfile?> getProfile() async {
    final rows = await _db.query('maquis_profile', where: 'id = ?', whereArgs: [1], limit: 1);
    return rows.isEmpty ? null : MaquisProfile.fromMap(rows.first);
  }

  Future<MaquisProfile> saveProfile(MaquisProfileDraft draft) async {
    if (!draft.isValid) {
      throw ArgumentError('Le nom, le propriétaire, le téléphone et la ville sont requis.');
    }
    return _db.transaction((txn) async {
      final existing = await txn.query('maquis_profile', where: 'id = ?', whereArgs: [1], limit: 1);
      final configuredAt = existing.isEmpty
          ? DateTime.now().millisecondsSinceEpoch
          : existing.first['configure_le_ms'] as int;
      await txn.insert('maquis_profile', {
        'id': 1,
        'nom': draft.name.trim(),
        'proprietaire': draft.ownerName.trim(),
        'gerant': draft.managerName.trim(),
        'telephone': draft.phone.trim(),
        'ville': draft.city.trim(),
        'adresse': draft.address.trim(),
        'configure_le_ms': configuredAt,
      }, conflictAlgorithm: ConflictAlgorithm.replace);
      final rows = await txn.query('maquis_profile', where: 'id = ?', whereArgs: [1], limit: 1);
      return MaquisProfile.fromMap(rows.single);
    });
  }

  Future<MaquisSnapshot> snapshot() async {
    final drinks = (await _db.query('boissons',orderBy:'nom ASC'))
      .map(Drink.fromMap).toList();
    final sales = (await _db.query('ventes',orderBy:'date_ms DESC, id DESC'))
      .map(Sale.fromMap).toList();
    final expenses = (await _db.query('depenses',orderBy:'date_ms DESC'))
      .map(Expense.fromMap).toList();
    return MaquisSnapshot(drinks:drinks,sales:sales,expenses:expenses);
  }

  Future<void> addDrink({required String name, required int purchasePrice,
    required int salePrice,required int stock,String? barcode}) async {
    if(name.trim().isEmpty || purchasePrice<0 || salePrice<=0 || stock<0){
      throw ArgumentError('Nom, prix ou stock invalide.');
    }
    final trimmed=barcode?.trim() ?? '';
    await _db.insert('boissons', {
      'nom':name.trim(), 'code_barres':trimmed.isEmpty?null:trimmed,
      'prix_achat':purchasePrice,'prix_vente':salePrice,'stock':stock,
    });
  }

  Future<void> restock({required int id, required int quantity,
    required int purchasePrice}) async {
    if(quantity<=0 || purchasePrice<0) throw ArgumentError('Approvisionnement invalide.');
    await _db.transaction((txn) async {
      final rows=await txn.rawUpdate(
        'UPDATE boissons SET stock = stock + ?, prix_achat = ? WHERE id = ?',
        [quantity,purchasePrice,id],
      );
      if(rows!=1) throw StateError('Boisson introuvable.');
    });
  }

  Future<void> addExpense(String label, int amount) async {
    if(label.trim().isEmpty || amount<0) throw ArgumentError('Dépense invalide.');
    await _db.insert('depenses', {
      'libelle':label.trim(), 'montant':amount,
      'date_ms':DateTime.now().millisecondsSinceEpoch,
    });
  }

  Future<Sale> sellByBarcode(String code, String server) async {
    final matches=await _db.query('boissons',
      where:'code_barres = ?', whereArgs:[code.trim()],limit:1);
    if(matches.isEmpty) throw StateError('Code-barres inconnu : aucune vente enregistrée.');
    return sellById(matches.first['id'] as int,server);
  }

  Future<Sale> sellById(int id,String server) async {
    if(server.trim().isEmpty) throw ArgumentError('Serveur obligatoire.');
    return _db.transaction<Sale>((txn) async {
      final rows=await txn.query('boissons',where:'id = ?',whereArgs:[id],limit:1);
      if(rows.isEmpty) throw StateError('Boisson inconnue.');
      final drink=Drink.fromMap(rows.first);
      if(drink.stock<1) throw StateError('Rupture de stock : vente refusée.');
      final updated=await txn.rawUpdate(
        'UPDATE boissons SET stock = stock - 1 WHERE id = ? AND stock > 0',[id],
      );
      if(updated!=1) throw StateError('Stock insuffisant.');
      final now=DateTime.now().millisecondsSinceEpoch;
      final saleId=await txn.insert('ventes', {
        'id_boisson':id,'boisson':drink.name,'serveur':server.trim(),
        'prix_achat':drink.purchasePrice,'prix_vente':drink.salePrice,
        'date_ms':now,
      });
      return Sale(id:saleId,drinkName:drink.name,server:server,
        price:drink.salePrice,cost:drink.purchasePrice,
        timestamp:DateTime.fromMillisecondsSinceEpoch(now));
    });
  }
}
